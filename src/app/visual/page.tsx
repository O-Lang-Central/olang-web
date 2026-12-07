import VisualBuilderClient from '@/components/visual/VisualBuilderClient';

export const metadata = {
  title: 'O-Lang Visual Builder | Studio',
  description: 'Design governed AI workflows visually.',
};

export default function VisualPage() {
  return (
    <div className="h-screen w-screen overflow-hidden bg-background text-foreground">
      <VisualBuilderClient />
    </div>
  );
}