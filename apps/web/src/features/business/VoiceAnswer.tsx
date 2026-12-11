import { useEffect, useRef, useState } from "react";
import { useI18n } from "../../shared/i18n";

interface Recognition {
  lang: string; continuous: boolean; interimResults: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
}
type SpeechWindow = Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

/** Explicit browser voice input. The transcript remains an editable draft until the owner sends it. */
export function VoiceAnswer({ disabled, language, onTranscript }: { disabled: boolean; language: "ar" | "en"; onTranscript: (text: string) => void }) {
  const { tx } = useI18n();
  const speech = window as SpeechWindow;
  const Constructor = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  const recognition = useRef<Recognition | null>(null), timer = useRef<ReturnType<typeof setTimeout>>();
  const [recording, setRecording] = useState(false), [error, setError] = useState("");
  const deliver = useRef(onTranscript); deliver.current = onTranscript;
  const cleanup = () => { clearTimeout(timer.current); const active = recognition.current; recognition.current = null; if (active) { active.onresult = null; active.onerror = null; active.onend = null; active.abort(); } };
  useEffect(() => () => cleanup(), []);
  useEffect(() => { if (disabled) { cleanup(); setRecording(false); } }, [disabled]);
  const start = () => {
    if (!Constructor || disabled) return;
    cleanup(); setError("");
    const active = new Constructor(); recognition.current = active;
    let delivered = 0;
    active.lang = language === "ar" ? "ar-EG" : "en-US";
    active.continuous = false; active.interimResults = false;
    active.onresult = event => {
      if (recognition.current !== active) return;
      const results = Array.from(event.results);
      const text = results.slice(delivered).filter(result => result.isFinal).map(result => result[0].transcript).join(" ").trim().slice(0, 2000);
      delivered = results.filter(result => result.isFinal).length;
      if (text) deliver.current(text);
    };
    active.onerror = () => { if (recognition.current === active) { setError("Voice input is unavailable or microphone access was denied. You can type your answer."); cleanup(); setRecording(false); } };
    active.onend = () => { if (recognition.current === active) { cleanup(); setRecording(false); } };
    try { active.start(); setRecording(true); timer.current = setTimeout(() => active.stop(), 60000); }
    catch { cleanup(); setRecording(false); setError("Voice input is unavailable or microphone access was denied. You can type your answer."); }
  };
  return <div className="voice-answer">
    <p className="muted small">{tx("Optional voice input uses your browser's speech service, which may process audio online. Review the text before sending. Audio is not stored by this app.")}</p>
    {Constructor ? <button type="button" className="secondary" disabled={disabled} aria-pressed={recording} onClick={() => recording ? recognition.current?.stop() : start()}>{recording ? tx("Stop recording") : tx("Answer by voice")}</button> : <p className="muted small">{tx("Voice input is not supported in this browser. You can type your answer.")}</p>}
    {recording && <p role="status">{tx("Listening, up to 60 seconds. Your answer will not be sent automatically.")}</p>}
    {error && <p role="alert" className="error">{tx(error)}</p>}
  </div>;
}
