import { SkeletonCard } from "@/components/UiPrimitives";

export default function DeskLoading() {
  return (
    <div className="mx-auto max-w-[1360px] space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <SkeletonCard lines={2} />
      <SkeletonCard lines={5} />
    </div>
  );
}
