import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Mic, Square } from "lucide-react";

type Recognition = {
  start(): void;
  abort(): void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

const subscribe = () => () => {};
function browserRecognition() {
  const browser = window as Window & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };
  return browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
}
export function Dictate({ onText, onError }: { onText: (text: string) => void; onError: (message: string) => void }) {
  const engine = useRef<Recognition | null>(null);
  const supported = useSyncExternalStore(subscribe, () => !!browserRecognition(), () => false);
  const [active, setActive] = useState(false);
  useEffect(() => {
    const Api = browserRecognition();
    if (!Api) return;
    engine.current = new Api();
    return () => {
      if (!engine.current) return;
      engine.current.onresult = engine.current.onerror = engine.current.onend = null;
      engine.current.abort();
    };
  }, []);
  if (!supported) return null;
  function toggle() {
    const recognition = engine.current;
    if (!recognition) return;
    if (active) { recognition.onerror = null; recognition.abort(); return; }
    recognition.onresult = e => onText(e.results[0][0].transcript);
    recognition.onend = () => setActive(false);
    recognition.onerror = () => onError("Dictation stopped. Check microphone access or type your message.");
    try { recognition.start(); setActive(true); } catch { onError("Your microphone is unavailable."); }
  }
  return <button type="button" aria-label={active ? "Stop dictation" : "Dictate message"} aria-pressed={active} onClick={toggle} className="grid size-10 shrink-0 place-items-center self-center rounded-full hover:bg-accent">{active ? <Square className="size-4" /> : <Mic className="size-5" />}</button>;
}
