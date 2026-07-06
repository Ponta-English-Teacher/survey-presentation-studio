import SessionProvider from "@/components/shell/SessionProvider";
import StageNav from "@/components/shell/StageNav";

export default function SessionLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <SessionProvider>
      <StageNav />
      {children}
    </SessionProvider>
  );
}
