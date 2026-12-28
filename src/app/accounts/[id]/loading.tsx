import { Bone, SkCard, SkTabs, SkeletonPage } from "@/components/kit/skeleton";

/** A company record: name and facts, the next step, the tabs, then the main column and the rail. */
export default function Loading() {
  return (
    <SkeletonPage label="company">
      <Bone w={160} h={12} />
      <header className="pf-rh">
        <Bone w={52} h={52} r={14} />
        <div className="sk-stack" style={{ flex: 1 }}>
          <Bone w={240} h={30} r={8} />
          <Bone w={360} h={12} />
          <span className="sk-row"><Bone w={70} h={20} r={999} /><Bone w={80} h={20} r={999} /><Bone w={96} h={20} r={999} /></span>
          <Bone w={520} h={6} r={999} />
        </div>
        <div className="pf-act"><Bone w={104} h={36} r={10} /><Bone w={36} h={36} r={10} /></div>
      </header>
      <Bone h={64} r={16} />
      <SkTabs n={6} />
      <div className="pf-rec">
        <div className="pf-rec-main"><SkCard lines={4} /><SkCard lines={5} /></div>
        <aside className="pf-rec-rail"><SkCard lines={5} /><SkCard lines={3} /></aside>
      </div>
    </SkeletonPage>
  );
}
