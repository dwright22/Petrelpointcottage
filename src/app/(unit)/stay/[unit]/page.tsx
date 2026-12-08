import { BuildCheck } from '@/components/BuildCheck';

// Placeholder list for the build check. The six real units come with the logic port.
const UNITS: Record<string, string> = { 'sea-cottage': 'Sea Cottage' };

// Only the listed units exist. Any other address is a 404.
export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(UNITS).map((unit) => ({ unit }));
}

export default async function UnitPage({ params }: { params: Promise<{ unit: string }> }) {
  const { unit } = await params;
  return <BuildCheck heading={UNITS[unit] ?? unit} />;
}
