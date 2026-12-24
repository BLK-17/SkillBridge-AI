import { EventEmitter } from 'node:events';

const MAX_BUFFER_SIZE = 200;
const HEARTBEAT_INTERVAL_MS = 15000;

const emitter = new EventEmitter();
emitter.setMaxListeners(500);

let sequence = 0;
const recentEvents = [];

function toSafeEventJob(job = {}) {
    return {
        id: String(job.id || job.internalDbId || ''),
        externalJobId: job.externalJobId || job.external_job_id || null,
        sourceQueue: job.sourceQueue || 'bullmq',
        queueName: job.queueName || job.queue_name || null,
        jobType: job.jobType || job.job_type || 'unknown',
        status: job.status || 'queued',
        progressPct: Number(job.progressPct ?? job.progress_pct ?? 0),
        currentStage: job.currentStage || job.current_stage || null,
        failureCategory: job.failureCategory || job.failure_category || null,
        attempts: Number(job.attempts ?? 0),
        maxAttempts: Number(job.maxAttempts ?? job.max_attempts ?? 0),
        nextRetryAt: job.nextRetryAt || job.next_retry_at || null,
        userId: job.userId || job.user_id || null,
        collegeUserId: job.collegeUserId || job.college_user_id || null,
        updatedAt: job.updatedAt || job.updated_at || new Date().toISOString()
    };
}

export function canActorReceiveJobEvent(actor, eventJob) {
    if (!actor || !eventJob) return false;
    const role = String(actor.role || '').toLowerCase();
    const actorId = String(actor.userId || actor.id || '');
    if (!actorId) return false;

    if (role === 'admin') return true;
    if (eventJob.userId && String(eventJob.userId) === actorId) return true;
    if (role === 'college' && eventJob.collegeUserId && String(eventJob.collegeUserId) === actorId) {
        return true;
    }
    if (role === 'faculty' && actor.collegeUserId && eventJob.collegeUserId && String(eventJob.collegeUserId) === String(actor.collegeUserId)) {
        return true;
    }
    return false;
}

export function publishJobEvent({ type = 'job.updated', job } = {}) {
    if (!job) return null;
    sequence += 1;
    const event = {
        id: String(sequence),
        type: String(type || 'job.updated'),
        ts: new Date().toISOString(),
        job: toSafeEventJob(job)
    };
    recentEvents.push(event);
    if (recentEvents.length > MAX_BUFFER_SIZE) {
        recentEvents.shift();
    }
    emitter.emit('job_event', event);
    return event;
}

export function getMissedJobEvents(lastEventId, actor) {
    if (!lastEventId) return [];
    const lastSeq = Number.parseInt(String(lastEventId).trim(), 10);
    if (!Number.isFinite(lastSeq) || lastSeq < 0) return [];
    return recentEvents.filter((evt) => {
        const evtSeq = Number.parseInt(evt.id, 10);
        return evtSeq > lastSeq && canActorReceiveJobEvent(actor, evt.job);
    });
}

function writeSseFrame(res, { id = null, event = 'message', data = {} }) {
    if (res.writableEnded || res.destroyed) return false;
    let frame = '';
    if (id !== null && id !== undefined) frame += `id: ${String(id)}\n`;
    if (event) frame += `event: ${String(event)}\n`;
    frame += `data: ${JSON.stringify(data)}\n\n`;
    return res.write(frame);
}

/**
 * Strips owner-routing fields not needed by the browser subscriber (keeps userId only when own/admin).
 */
function toClientPayload(evt, actor) {
    const role = String(actor?.role || '').toLowerCase();
    const job = { ...evt.job };
    if (role !== 'admin') {
        delete job.collegeUserId;
    }
    return { type: evt.type, ts: evt.ts, job };
}

export function attachJobEventStream({ req, res, actor, heartbeatMs = HEARTBEAT_INTERVAL_MS }) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    let closed = false;
    let backpressured = false;

    const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        emitter.off('job_event', onEvent);
        res.off?.('drain', onDrain);
        res.off?.('close', cleanup);
        req.off?.('close', cleanup);
    };

    const onDrain = () => {
        backpressured = false;
    };

    const onEvent = (evt) => {
        if (closed || res.writableEnded || res.destroyed) {
            cleanup();
            return;
        }
        if (!canActorReceiveJobEvent(actor, evt.job)) return;
        if (backpressured && evt.type === 'job.progress') return;
        const ok = writeSseFrame(res, {
            id: evt.id,
            event: 'job',
            data: toClientPayload(evt, actor)
        });
        if (!ok) {
            backpressured = true;
        }
    };

    const heartbeat = setInterval(() => {
        if (closed || res.writableEnded || res.destroyed) {
            cleanup();
            return;
        }
        res.write(': keepalive\n\n');
    }, heartbeatMs);
    heartbeat.unref?.();

    res.on?.('drain', onDrain);
    res.on?.('close', cleanup);
    req.on?.('close', cleanup);

    writeSseFrame(res, {
        id: String(sequence),
        event: 'connected',
        data: {
            connectedAt: new Date().toISOString(),
            latestEventId: String(sequence),
            heartbeatMs
        }
    });

    const lastEventId = req.headers?.['last-event-id'];
    if (lastEventId) {
        const missed = getMissedJobEvents(lastEventId, actor);
        for (const evt of missed) {
            if (closed || res.writableEnded || res.destroyed) break;
            writeSseFrame(res, {
                id: evt.id,
                event: 'job',
                data: toClientPayload(evt, actor)
            });
        }
    }

    emitter.on('job_event', onEvent);
    return { cleanup };
}

export function resetJobEventsBufferForTests() {
    recentEvents.length = 0;
    sequence = 0;
}
