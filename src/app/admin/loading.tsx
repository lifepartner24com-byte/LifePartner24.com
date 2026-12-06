import { SkeletonCard } from "@/components/UiPrimitives";

export default function AdminLoading() {
  return (
    <div className="lp-container space-y-5 py-8">
      <SkeletonCard lines={2} />
      <SkeletonCard lines={5} />
    </div>
  );
}
