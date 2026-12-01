'use client';
/** Small pieces Design Studio's pages share: where its pages are, and a design's small picture. */
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { cn } from '@/lib/utils';

export const designHref = (workspaceId: string, path = '') =>
  `/app/w/${workspaceId}/a/design${path ? `/${path}` : ''}`;
export const editorHref = (workspaceId: string, designId: string) =>
  designHref(workspaceId, designId);
export const templatesHref = (workspaceId: string) => designHref(workspaceId, 'templates');

/**
 * A design's small picture, in its own shape inside a square tile; a plain page in that shape until the editor has
 * drawn one.
 */
export function DesignPicture({
  width,
  height,
  picture,
  className,
}: {
  width: number;
  height: number;
  picture: string | null | undefined;
  className?: string;
}) {
  const wide = width >= height;
  return (
    <div
      className={cn('flex aspect-square items-center justify-center bg-card-2 p-4', className)}
    >
      <div
        className="relative overflow-hidden rounded-[3px] bg-white shadow-1 ring-1 ring-black/5"
        style={{
          aspectRatio: `${width} / ${height}`,
          ...(wide ? { width: '100%' } : { height: '100%' }),
        }}
      >
        {picture ? (
          // A data URL the editor drew: nothing for the image optimizer to do.
          <img src={picture} alt="" className="h-full w-full object-contain" draggable={false} />
        ) : (
          <span className="absolute inset-0 flex items-center justify-center px-2 text-center text-[11.5px] text-[#9aa1ad]">
            {DESIGN_WORDS.designs.noPicture}
          </span>
        )}
      </div>
    </div>
  );
}
