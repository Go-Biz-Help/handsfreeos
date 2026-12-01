'use client';
/** Small pieces Design Studio's pages share: where its pages are, and a design's small picture. */
import { DESIGN_WORDS } from '@hfos/core/addons/design/words';
import { cn } from '@/lib/utils';

export const designHref = (workspaceId: string, path = '') =>
  `/app/w/${workspaceId}/a/design${path ? `/${path}` : ''}`;
export const editorHref = (workspaceId: string, designId: string) =>
  designHref(workspaceId, designId);
/** Templates: the ready-made ones (one kind of them when asked), or the business's own. */
export const templatesHref = (
  workspaceId: string,
  show?: { readonly kind?: string | null; readonly yours?: boolean },
) => {
  const base = designHref(workspaceId, 'templates');
  if (show?.yours) return `${base}?show=yours`;
  return show?.kind ? `${base}?kind=${show.kind}` : base;
};

/**
 * A design's small picture, in its own shape inside a square tile; a plain page in that shape until there's one,
 * saying `empty` (that it has none yet, unless told otherwise).
 */
export function DesignPicture({
  width,
  height,
  picture,
  empty,
  className,
}: {
  width: number;
  height: number;
  picture: string | null | undefined;
  empty?: string;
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
            {empty ?? DESIGN_WORDS.designs.noPicture}
          </span>
        )}
      </div>
    </div>
  );
}
