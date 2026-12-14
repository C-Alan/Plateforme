import { useState, useRef, useEffect } from 'react';

/**
 * Hook partagé pour enregistrer de vraies notes vocales via MediaRecorder
 * et lire les messages audio avec un élément HTML5 Audio réel.
 */
export function useVoiceRecorder() {
  const [isRecording, setIsRecording] = useState(false);
  const [duration, setDuration] = useState(0);
  const [playingId, setPlayingId] = useState(null);

  const recorderRef = useRef(null);
  const streamRef = useRef(null);
  const chunksRef = useRef([]);
  const audioElRef = useRef(null);

  useEffect(() => {
    let timer;
    if (isRecording) {
      timer = setInterval(() => setDuration((prev) => prev + 1), 1000);
    } else {
      setDuration(0);
    }
    return () => clearInterval(timer);
  }, [isRecording]);

  const cleanupRecording = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    recorderRef.current = null;
    chunksRef.current = [];
  };

  useEffect(() => {
    return () => {
      cleanupRecording();
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
    };
  }, []);

  const startRecording = async () => {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      alert("Votre navigateur ne prend pas en charge l'enregistrement micro.");
      return false;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.start();
      recorderRef.current = recorder;
      setIsRecording(true);
      return true;
    } catch {
      alert("Accès au microphone refusé. Veuillez autoriser le micro.");
      return false;
    }
  };

  const cancelRecording = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // Ignore
      }
    }
    cleanupRecording();
    setIsRecording(false);
  };

  const stopAndGetAudioDataUrl = () => {
    const recordedSeconds = Math.max(1, duration || 1);
    return new Promise((resolve) => {
      const rec = recorderRef.current;
      if (!rec || rec.state === 'inactive') {
        cleanupRecording();
        setIsRecording(false);
        resolve({ dataUrl: null, durationSeconds: recordedSeconds });
        return;
      }

      rec.onstop = () => {
        const mime = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mime });
        cleanupRecording();
        setIsRecording(false);

        if (blob.size === 0 || blob.size > 4 * 1024 * 1024) {
          resolve({ dataUrl: null, durationSeconds: recordedSeconds });
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => {
          resolve({
            dataUrl: typeof reader.result === 'string' ? reader.result : null,
            durationSeconds: recordedSeconds,
          });
        };
        reader.onerror = () => resolve({ dataUrl: null, durationSeconds: recordedSeconds });
        reader.readAsDataURL(blob);
      };

      try {
        rec.stop();
      } catch {
        cleanupRecording();
        setIsRecording(false);
        resolve({ dataUrl: null, durationSeconds: recordedSeconds });
      }
    });
  };

  const togglePlayback = (msgId, mediaUrl) => {
    if (playingId === msgId) {
      if (audioElRef.current) {
        audioElRef.current.pause();
        audioElRef.current = null;
      }
      setPlayingId(null);
      return;
    }

    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current = null;
    }

    if (!mediaUrl || !String(mediaUrl).startsWith('data:audio') && !String(mediaUrl).startsWith('blob:') && !String(mediaUrl).startsWith('http')) {
      return;
    }

    const audio = new Audio(mediaUrl);
    audioElRef.current = audio;
    setPlayingId(msgId);
    audio.onended = () => {
      setPlayingId(null);
      audioElRef.current = null;
    };
    audio.onerror = () => {
      setPlayingId(null);
      audioElRef.current = null;
    };
    audio.play().catch(() => {
      setPlayingId(null);
      audioElRef.current = null;
    });
  };

  return {
    isRecording,
    duration,
    playingId,
    startRecording,
    cancelRecording,
    stopAndGetAudioDataUrl,
    togglePlayback,
  };
}
