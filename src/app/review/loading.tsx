import { Bone, SkCard, SkHead, SkTabs, SkTiles, SkeletonPage } from "@/components/kit/skeleton";

/** Approvals: header, four tiles, the tabs, then the queue, the decision and its evidence. */
export default function Loading() {
  return (
    <SkeletonPage label="Approvals">
      <SkHead actions={1} />
      <SkTiles />
      <SkTabs n={2} right />
      <div className="rv2-grid three">
        <div className="sk-card sk-stack">
          <Bone w={60} h={11} /><Bone h={6} r={999} />
          {Array.from({ length: 6 }, (_, i) => (
            <span key={i} className="sk-stack sk-tight sk-qi"><Bone w={90} h={10} /><Bone w="80%" h={13} /><Bone w="95%" h={10} /></span>
          ))}
        </div>
        <SkCard lines={8} tall />
        <SkCard lines={6} />
      </div>
    </SkeletonPage>
  );
}
