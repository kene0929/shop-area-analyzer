/**
 * ページの上の検索窓から、飲食店マップへ「この場所を表示して」と伝える仕組み
 *
 * 検索窓はどのページにもあるので、飲食店マップが開いていないときは場所を預かっておき、
 * 飲食店マップが開いたときに渡します。住所をURLに入れないのは、アクセスの記録などに住所が残らないようにするためです。
 */
import type { Place } from "./area";

type Listener = (place: Place) => void;

let pending: Place | null = null;
const listeners = new Set<Listener>();

/** 場所を表示するよう頼む（飲食店マップが開いていればすぐ、開いていなければ開いたときに渡す） */
export function requestPlace(place: Place): void {
  if (listeners.size > 0) listeners.forEach((listener) => listener(place));
  else pending = place;
}

/** 頼まれた場所を受け取る（飲食店マップが使う）。戻り値は受け取りをやめる関数 */
export function onPlaceRequest(listener: Listener): () => void {
  listeners.add(listener);
  if (pending) {
    const place = pending;
    pending = null;
    queueMicrotask(() => listener(place));
  }
  return () => {
    listeners.delete(listener);
  };
}
