import { SkeletonCard } from "@/components/UiPrimitives";

export default function MemberLoading() {
  return (
    <div className="mx-auto max-w-[960px] space-y-5 px-4 py-8 sm:px-6 lg:px-8">
      <SkeletonCard lines={2} />
      <SkeletonCard lines={4} />
      <SkeletonCard lines={3} />
    </div>
  );
}
