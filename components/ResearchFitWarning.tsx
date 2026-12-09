"use client";

import { useMemo } from "react";
import Link from "next/link";
import { useSession } from "@/components/shell/SessionProvider";
import { researchFit } from "@/lib/research-fit";

/**
 * A warning (never part of the slides) when the research question or hypothesis
 * does not seem to match the uploaded survey. No AI request.
 */
export default function ResearchFitWarning({
  showLink = true,
}: {
  showLink?: boolean;
}) {
  const { dataset, researchContext, advice } = useSession();
  const fit = useMemo(
    () => (dataset ? researchFit(dataset, researchContext, advice) : null),
    [dataset, researchContext, advice],
  );
  if (!fit || (fit.question !== "mismatch" && fit.hypothesis !== "mismatch"))
    return null;
  const what =
    fit.question === "mismatch" && fit.hypothesis === "mismatch"
      ? "Your research question and hypothesis do"
      : fit.question === "mismatch"
        ? "Your research question does"
        : "Your hypothesis does";
  return (
    <div
      role="alert"
      className="text-sm bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-4 py-3 space-y-1"
      data-testid="research-fit-warning"
    >
      <p className="font-semibold">Please check your research setup</p>
      <p>
        {what} not seem to match the questions in your survey. If you uploaded a
        different survey, update your research topic, question and hypothesis so
        that they are about this survey.
        {fit.hypothesis === "mismatch" &&
          " Until then, the hypothesis is shown as “cannot be evaluated”."}{" "}
        {showLink && (
          <Link href="/" className="underline font-medium">
            Review Research Setup
          </Link>
        )}
      </p>
    </div>
  );
}
