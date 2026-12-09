"use client";

/**
 * 地図をタップ（クリック）したときに、地図の下の方に出す情報の枠
 *
 * スマホにはマウスがないので、「マウスを乗せると出る吹き出し」が使えない。
 * その代わりに、点やマスをタップしたときに、ここに情報を表示する（PCでクリックしたときも同じ）。
 */
type Props = {
  text: string | null; // 表示する文字（改行で区切る）。null なら何も表示しない
  onClose: () => void;
};

export default function TapInfo({ text, onClose }: Props) {
  if (!text) return null;
  return (
    <div className="absolute right-2 bottom-8 left-2 z-10 max-h-[45%] overflow-auto rounded border border-neutral-300 bg-white/95 p-2 pr-8 text-xs whitespace-pre-line text-neutral-800 shadow">
      <button className="absolute top-1 right-2 text-base leading-none text-neutral-500" aria-label="閉じる" onClick={onClose}>
        ×
      </button>
      {text}
    </div>
  );
}
