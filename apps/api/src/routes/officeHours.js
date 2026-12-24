import { Router } from 'express';
import { query as defaultQuery } from '../services/db.js';
import { requireRole } from '../middleware/role.js';
import { logAudit } from '../services/audit.js';
import {
    bookOfficeHourSlot,
    cancelOfficeHourBooking,
    completeOfficeHourBooking,
    createOfficeHourSlot,
    listAvailableSlotsForStudent,
    listFacultyAvailability,
    listOfficeHourBookings,
    rescheduleOfficeHourBooking,
    updateOfficeHourSlot
} from '../services/officeHoursService.js';

/**
 * Office Hours & Mentoring Scheduler API router (Module 4).
 * Mounted at `/api/office-hours`.
 */
export function createOfficeHoursRouter(deps = {}) {
    const router = Router();
    const dbQuery = deps.query || defaultQuery;

    router.use((req, res, next) => {
        if (!req.user) return res.status(401).json({ error: 'Authentication required' });
        return next();
    });

    router.get('/availability', requireRole('faculty'), async (req, res, next) => {
        try {
            const result = await listFacultyAvailability(req.user.userId, req.query, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/slots', requireRole('faculty'), async (req, res, next) => {
        try {
            const slot = await createOfficeHourSlot({
                facultyUserId: req.user.userId,
                payload: req.body || {}
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'office_hour_slot',
                entityId: slot.id,
                details: { startsAt: slot.starts_at, endsAt: slot.ends_at, capacity: slot.capacity, isBlocked: slot.is_blocked },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, slot });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/slots/:id', requireRole('faculty'), async (req, res, next) => {
        try {
            const slot = await updateOfficeHourSlot({
                facultyUserId: req.user.userId,
                slotId: req.params.id,
                payload: req.body || {}
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'UPDATE',
                entityType: 'office_hour_slot',
                entityId: slot.id,
                details: { status: slot.status, isBlocked: slot.is_blocked, capacity: slot.capacity },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, slot });
        } catch (error) {
            next(error);
        }
    });

    router.get('/slots', requireRole('student', 'faculty'), async (req, res, next) => {
        try {
            const result = req.user.role === 'faculty'
                ? await listFacultyAvailability(req.user.userId, req.query, dbQuery)
                : await listAvailableSlotsForStudent(req.user.userId, req.query, dbQuery);
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.post('/bookings', requireRole('student'), async (req, res, next) => {
        try {
            const result = await bookOfficeHourSlot({
                studentId: req.user.userId,
                slotId: req.body?.slotId,
                topic: req.body?.topic,
                notes: req.body?.notes || null
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CREATE',
                entityType: 'office_hour_booking',
                entityId: result.booking.id,
                details: { slotId: result.booking.slot_id, calendarEventUid: result.booking.calendar_event_uid },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.status(201).json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.get('/bookings', requireRole('student', 'faculty'), async (req, res, next) => {
        try {
            const result = await listOfficeHourBookings({
                actorUserId: req.user.userId,
                actorRole: req.user.role,
                queryParams: req.query,
                dbQuery
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/bookings/:id/cancel', requireRole('student', 'faculty'), async (req, res, next) => {
        try {
            const result = await cancelOfficeHourBooking({
                actorUserId: req.user.userId,
                actorRole: req.user.role,
                bookingId: req.params.id,
                reason: req.body?.reason || null
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'CANCEL',
                entityType: 'office_hour_booking',
                entityId: req.params.id,
                details: { reason: req.body?.reason || null },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/bookings/:id/reschedule', requireRole('student', 'faculty'), async (req, res, next) => {
        try {
            const result = await rescheduleOfficeHourBooking({
                actorUserId: req.user.userId,
                actorRole: req.user.role,
                bookingId: req.params.id,
                newSlotId: req.body?.newSlotId,
                reason: req.body?.reason || null
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'RESCHEDULE',
                entityType: 'office_hour_booking',
                entityId: result.booking.id,
                details: { previousBookingId: req.params.id, newSlotId: req.body?.newSlotId },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    router.patch('/bookings/:id/complete', requireRole('faculty'), async (req, res, next) => {
        try {
            const result = await completeOfficeHourBooking({
                facultyUserId: req.user.userId,
                bookingId: req.params.id,
                facultyNotes: req.body?.facultyNotes || null,
                dbQuery
            });
            await logAudit({
                userId: req.user.userId,
                userEmail: req.user.email,
                userRole: req.user.role,
                action: 'COMPLETE',
                entityType: 'office_hour_booking',
                entityId: req.params.id,
                details: { hasNotes: Boolean(req.body?.facultyNotes) },
                ipAddress: req.ip || req.socket?.remoteAddress
            });
            res.json({ ok: true, ...result });
        } catch (error) {
            next(error);
        }
    });

    return router;
}

export const officeHoursRouter = createOfficeHoursRouter();
