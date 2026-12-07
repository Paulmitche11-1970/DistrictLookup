import styles from './ca-official-badge.module.css';

export default function CaOfficialBadge({ verified }: { verified?: boolean }) {
  if (!verified) return null;
  return (
    <span className={styles.badge} data-ca-official="true"
      title="School district exterior verified against CDE's 2025–26 DistrictAreas2526 file: within 5 meters and at least 99.9% footprint overlap. This does not certify internal trustee boundaries or imply state endorsement of this tool.">
      <span aria-hidden="true">★</span> CA Official
    </span>
  );
}
