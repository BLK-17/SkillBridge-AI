import { useEffect, useRef, useState } from 'react';
import { Camera, CameraOff, CheckCircle2, Clock } from 'lucide-react';
import { ActionButton, Badge, Card } from '../UI';
import { formatPracticeDuration, isVideoCaptureSupported, stopMediaStream } from '../../lib/interviewVideo';

export default function VideoPracticePanel() {
    const videoRef = useRef(null);
    const streamRef = useRef(null);
    const [active, setActive] = useState(false);
    const [seconds, setSeconds] = useState(0);
    const [error, setError] = useState('');

    useEffect(() => {
        if (!active) return undefined;
        const timer = setInterval(() => setSeconds((s) => s + 1), 1000);
        return () => clearInterval(timer);
    }, [active]);

    useEffect(() => () => {
        stopMediaStream(streamRef.current);
        streamRef.current = null;
    }, []);

    const startCamera = async () => {
        setError('');
        if (!isVideoCaptureSupported()) {
            setError('Camera preview is not supported in this browser environment.');
            return;
        }
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' }, audio: false });
            streamRef.current = stream;
            if (videoRef.current) {
                videoRef.current.srcObject = stream;
            }
            setSeconds(0);
            setActive(true);
        } catch (err) {
            setError(err?.message || 'Camera permission denied or device unavailable.');
        }
    };

    const stopCamera = () => {
        stopMediaStream(streamRef.current);
        streamRef.current = null;
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }
        setActive(false);
    };

    return (
        <Card className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <div className="flex items-center gap-2">
                        <h3 className="text-base font-semibold text-ink">Video-Assisted Practice Mirror</h3>
                        <Badge variant={active ? 'default' : 'slate'}>
                            {active ? 'Camera Active (Local Only)' : 'Camera Off'}
                        </Badge>
                    </div>
                    <p className="text-xs text-muted mt-1">
                        Optional local-only camera preview for eye contact, framing, and pacing rehearsal. No video is uploaded.
                    </p>
                </div>

                <div className="flex items-center gap-2">
                    {active && (
                        <span className="mono inline-flex items-center gap-1 text-xs text-teal font-semibold">
                            <Clock size={13} /> {formatPracticeDuration(seconds)}
                        </span>
                    )}
                    <ActionButton
                        type="button"
                        size="sm"
                        variant={active ? 'danger' : 'secondary'}
                        icon={active ? CameraOff : Camera}
                        onClick={active ? stopCamera : startCamera}
                    >
                        {active ? 'Stop Camera' : 'Enable Camera Check'}
                    </ActionButton>
                </div>
            </div>

            {error && (
                <p role="alert" className="text-xs text-coral font-medium">
                    {error}
                </p>
            )}

            <div className="grid gap-4 md:grid-cols-3 items-center">
                <div className="md:col-span-2 aspect-video rounded-xl border border-border bg-paper flex items-center justify-center overflow-hidden">
                    <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className={`w-full h-full object-cover ${active ? 'block' : 'hidden'}`}
                    />
                    {!active && (
                        <div className="text-center p-6 text-xs text-muted">
                            <Camera size={24} className="mx-auto mb-2 text-teal" />
                            Camera stays off until you explicitly start a local rehearsal check.
                        </div>
                    )}
                </div>
                <ul className="space-y-2 text-xs text-ink-soft">
                    <li className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-teal mt-0.5 shrink-0" />
                        Keep eye line level with the camera lens during structured STAR responses.
                    </li>
                    <li className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-teal mt-0.5 shrink-0" />
                        Target 60–90 seconds per behavioral or architecture answer.
                    </li>
                    <li className="flex items-start gap-2">
                        <CheckCircle2 size={14} className="text-teal mt-0.5 shrink-0" />
                        Stream releases immediately when stopped or leaving this screen.
                    </li>
                </ul>
            </div>
        </Card>
    );
}
