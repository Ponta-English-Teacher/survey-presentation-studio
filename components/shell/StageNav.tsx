"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "@/components/shell/SessionProvider";

const STAGES = [
  { n: 1, label: "Research Setup", href: "/" },
  { n: 2, label: "Data Explorer",  href: "/findings" },
  { n: 3, label: "AI Coach",       href: "/coach" },
  { n: 4, label: "Presentation",   href: "/builder" },
  { n: 5, label: "Review",         href: "/review" },
  { n: 6, label: "Notes",          href: "/notes" },
] as const;

function stageAvailable(
  href: string,
  session: ReturnType<typeof useSession>
): boolean {
  const { base, recommendedOrder, blueprint, review } = session;
  if (href === "/") return true;
  if (!base) return false;
  if (href === "/findings" || href === "/coach") return true;
  if (href === "/builder") return recommendedOrder.length > 0;
  if (href === "/review") return blueprint !== null;
  if (href === "/notes") return review !== null;
  return false;
}

export default function StageNav() {
  const session = useSession();
  const pathname = usePathname();

  if (!session.base) return null;

  return (
    <nav className="bg-white border-b border-gray-200">
      <div className="max-w-5xl mx-auto px-4">
        <ol className="flex items-stretch overflow-x-auto">
          {STAGES.map((stage) => {
            const active = pathname === stage.href;
            const available = stageAvailable(stage.href, session);

            const label = (
              <span className="flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className={`w-5 h-5 rounded-full text-[10px] font-bold flex items-center justify-center flex-shrink-0 ${
                    active
                      ? "bg-blue-600 text-white"
                      : available
                      ? "bg-gray-200 text-gray-600"
                      : "bg-gray-100 text-gray-400"
                  }`}
                >
                  {stage.n}
                </span>
                <span
                  className={`text-[13px] font-medium ${
                    active
                      ? "text-blue-700"
                      : available
                      ? "text-gray-700"
                      : "text-gray-400"
                  }`}
                >
                  {stage.label}
                </span>
              </span>
            );

            return (
              <li
                key={stage.href}
                className={`relative flex items-center px-4 py-3 border-b-2 transition-colors ${
                  active ? "border-blue-600" : "border-transparent"
                }`}
              >
                {available && !active ? (
                  <Link href={stage.href} className="hover:opacity-75 transition-opacity">
                    {label}
                  </Link>
                ) : (
                  <span className={available ? "cursor-default" : "cursor-not-allowed"}>
                    {label}
                  </span>
                )}
              </li>
            );
          })}
        </ol>
      </div>
    </nav>
  );
}
