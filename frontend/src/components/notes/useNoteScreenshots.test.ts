import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PointerEvent } from "react";
import { EMPTY_FORM } from "./notesPageHelpers";
import { useNoteScreenshots } from "./useNoteScreenshots";

function setup() {
  const track = Object.assign(new EventTarget(), {
    getSettings: () => ({ width: 800, height: 600 }),
    stop: vi.fn(),
  });
  const stream = { getVideoTracks: () => [track], getTracks: () => [track] };
  const getDisplayMedia = vi.fn(async () => stream);
  vi.stubGlobal("navigator", Object.create(navigator, { mediaDevices: { value: { getDisplayMedia } } }));
  const createObjectURL = vi.fn(() => "blob:preview");
  const revokeObjectURL = vi.fn();
  vi.stubGlobal("URL", class extends URL {
    static createObjectURL = createObjectURL;
    static revokeObjectURL = revokeObjectURL;
  });
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockImplementation(async function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event("loadeddata"));
  });
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  const encode = vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((callback) => {
    callback(new Blob(["frame"], { type: "image/png" }));
  });

  const upload = vi.fn();
  const params = {
    activeForm: EMPTY_FORM, setForm: vi.fn(), editingNoteId: null, setEditingNoteId: vi.fn(),
    isBusy: false, screenshotNoteTaskId: "1", noteBodyRef: { current: null },
    createNote: {}, updateNote: {}, uploadScreenshot: { isPending: false, mutate: upload },
    refetchNotes: vi.fn(),
  } as unknown as Parameters<typeof useNoteScreenshots>[0];
  const { result, unmount } = renderHook(() => useNoteScreenshots(params));
  let finished: Promise<void>;
  const start = async () => {
    await act(async () => {
      finished = result.current.handleTakeScreenshot({ id: 7, title: "Note", contentType: "PLAIN_TEXT", body: "" });
    });
  };
  const confirmSelection = async () => {
    const image = document.createElement("img");
    image.setPointerCapture = vi.fn();
    image.getBoundingClientRect = () => new DOMRect(0, 0, 400, 300);
    result.current.cropImageRef.current = image;
    const pointer = (clientX: number, clientY: number) =>
      ({ currentTarget: image, clientX, clientY, pointerId: 1 } as PointerEvent<HTMLImageElement>);
    act(() => result.current.handleCropPointerDown(pointer(10, 20)));
    act(() => result.current.handleCropPointerUp(pointer(90, 80)));
    await act(async () => {
      await result.current.confirmCropOverlay();
      await finished;
    });
  };
  return { result, start, confirmSelection, finish: () => finished, unmount, play, track, stream, getDisplayMedia, encode, createObjectURL, revokeObjectURL, upload };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("screen capture lifetime", () => {
  it("stops sharing before the user crops and releases the preview after uploading the selected area", async () => {
    const { result, start, confirmSelection, track, play, revokeObjectURL, upload } = setup();
    await start();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect((play.mock.contexts[0] as HTMLMediaElement).srcObject).toBeNull();
    expect(result.current.cropOverlay?.imageSrc).toBe("blob:preview");
    expect(revokeObjectURL).not.toHaveBeenCalled();

    await confirmSelection();
    expect(upload).toHaveBeenCalledWith(expect.objectContaining({ noteId: 7, width: 160, height: 120, file: expect.any(File) }), expect.anything());
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:preview");
    expect(result.current.cropOverlay).toBeNull();
  });

  it.each(["escape", "unmount"])("settles a pending crop on %s without uploading", async (reason) => {
    const { start, finish, unmount, revokeObjectURL, upload } = setup();
    await start();
    await act(async () => {
      if (reason === "unmount") unmount();
      else window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
      await finish();
    });
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:preview");
    expect(upload).not.toHaveBeenCalled();
  });

  it("stops a late stream when the chooser resolves after navigation", async () => {
    const { start, finish, getDisplayMedia, stream, track, play, unmount } = setup();
    let grant!: (value: typeof stream) => void;
    getDisplayMedia.mockReturnValueOnce(new Promise((resolve) => { grant = resolve; }));
    await start();
    unmount();
    grant(stream);
    await finish();
    expect(track.stop).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();
  });

  it("settles even if playback never produces a frame before unmount", async () => {
    const { start, finish, unmount, play, track, createObjectURL } = setup();
    play.mockImplementationOnce(() => new Promise(() => {}));
    await start();
    expect(play).toHaveBeenCalledOnce();
    unmount();
    await finish();
    expect(track.stop).toHaveBeenCalledOnce();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("releases the preview if the crop fails to encode", async () => {
    const { start, result, encode, confirmSelection, revokeObjectURL, upload } = setup();
    await start();
    encode.mockImplementationOnce((callback) => callback(null));
    await confirmSelection();
    expect(upload).not.toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledExactlyOnceWith("blob:preview");
    expect(result.current.screenshotMessages[7].kind).toBe("error");
  });
});
