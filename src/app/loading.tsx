import { SkeletonCard } from "@/components/UiPrimitives";

export default function PublicLoading() {
  return (
    <div className="mx-auto max-w-[1120px] space-y-6 px-4 py-10 sm:px-6 lg:px-8">
      <SkeletonCard lines={4} />
      <div className="grid gap-6 md:grid-cols-2">
        <SkeletonCard lines={3} />
        <SkeletonCard lines={3} />
      </div>
    </div>
  );
}
