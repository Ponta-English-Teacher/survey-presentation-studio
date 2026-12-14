import type { Slide } from "@/lib/studio/deck";
import { jaNarration, type LangData } from "@/lib/studio/language";
import { RubyText } from "./RubyText";

/** The narration in the chosen language(s), each clearly labelled when both are shown. */
export function NarrationText({ slide, lang, dark = false }: { slide: Slide; lang: LangData; dark?: boolean }) {
  const faint = dark ? "text-gray-500" : "text-gray-400";
  const label = `text-xs font-semibold ${dark ? "text-emerald-300" : "text-emerald-700"}`;
  const english = slide.narration.trim();
  const ja = jaNarration(lang, slide);
  const both = lang.narration === "both";
  if (!english && !ja.entry) return <p className={faint}>(No narration yet)</p>;
  return (
    <div className="space-y-2">
      {lang.narration !== "ja" && (
        <div>
          {both && <p className={label}>English</p>}
          <p className="whitespace-pre-wrap" lang="en">{english || <span className={faint}>(No English narration)</span>}</p>
        </div>
      )}
      {lang.narration !== "en" && (
        <div>
          {both && <p className={label}>日本語 (Japanese)</p>}
          {ja.state === "outdated" && <p className="text-xs text-amber-600">The English has changed since this Japanese was made.</p>}
          {ja.entry ? (
            <p className={`whitespace-pre-wrap ${lang.furigana && ja.entry.readings ? "leading-loose" : ""}`} lang="ja">
              <RubyText text={ja.entry.text} readings={lang.furigana ? ja.entry.readings : null} />
            </p>
          ) : (
            <p className={faint}>(Japanese narration not prepared yet)</p>
          )}
        </div>
      )}
    </div>
  );
}
