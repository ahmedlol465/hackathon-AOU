// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { VoiceAnswer } from "../../src/features/business/VoiceAnswer";
import { setLocale } from "../../src/shared/i18n";
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
it("records only after a click, leaves the transcript for review and aborts on navigation", () => {
  setLocale("en");
  class Speech {
    lang = ""; continuous = false; interimResults = false;
    onresult: ((event: unknown) => void) | null = null; onend: (() => void) | null = null; onerror: (() => void) | null = null;
    start = vi.fn(); stop = vi.fn(); abort = vi.fn();
  }
  const active = new Speech();
  vi.stubGlobal("SpeechRecognition", function () { return active; });
  const received = vi.fn(); const { unmount } = render(<VoiceAnswer disabled={false} language="ar" onTranscript={received} />);
  expect(active.start).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Answer by voice" }));
  expect(active.start).toHaveBeenCalledOnce(); expect(active.lang).toBe("ar-EG");
  active.onresult?.({ results: [{ isFinal: true, 0: { transcript: "صوت العلامة ودود" } }] });
  expect(received).toHaveBeenCalledWith("صوت العلامة ودود");
  unmount(); expect(active.abort).toHaveBeenCalledOnce(); expect(active.onresult).toBeNull();
});
it("explains unsupported voice input and preserves typing as the alternative", () => {
  setLocale("en"); render(<VoiceAnswer disabled={false} language="en" onTranscript={vi.fn()} />);
  expect(screen.getByText("Voice input is not supported in this browser. You can type your answer.")).toBeInTheDocument();
});
