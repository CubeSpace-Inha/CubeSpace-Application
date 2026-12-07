// GitHub Brand Toolkit의 Invertocat과 Simple Icons의 회사별 심벌을 로컬 자산으로 표시한다.
export function ArchiveBrandMark({ brand, label }: { brand: string; label?: string }) {
  return (
    <span
      className="archiveBrandMark"
      data-brand={brand.toLowerCase()}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      title={label}
    />
  );
}
