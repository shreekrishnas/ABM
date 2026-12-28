import { SkCard, SkHead, SkTiles, SkeletonPage } from "@/components/kit/skeleton";

/** Any page without its own loading screen: a header, four tiles and one block. */
export default function Loading() {
  return (
    <SkeletonPage label="page">
      <SkHead />
      <SkTiles />
      <SkCard lines={6} tall />
    </SkeletonPage>
  );
}
