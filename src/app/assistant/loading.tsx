import { Skeleton } from "@/components/ui/Skeleton";

export default function Loading() {
  return (
    <div className="v6-page mx-auto w-full max-w-3xl px-4 py-8" role="status">
      <span className="sr-only">Chargement de l’assistant…</span>
      <Skeleton className="h-10 w-48" />
      <Skeleton className="h-40 w-full" />
    </div>
  );
}
