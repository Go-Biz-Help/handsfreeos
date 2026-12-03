import type { DesignPageDrawOutput } from '@hfos/core/addons/design/phone';
import { DESIGN_WORDS as W } from '@hfos/core/addons/design/words';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/** The phone has no share sheet to hand a file to. Its words say what to do instead. */
export class CantShare extends Error {}

/**
 * Sharing a page of a design from the phone (docs/designstudio.md, "On the phone"): the picture the worker drew, put
 * in the phone's cache under the design's own name and handed to the phone's share sheet. From there it's a text, an
 * email, Photos, Files or a printer, whichever the person picks. Nothing is kept: the cache is the phone's to clear,
 * and the next share writes the file again.
 *
 * The share sheet rather than straight into Photos, as a form's QR code goes (`@/forms/qr-image`): saving there
 * directly would need the app to ask for the person's photos, for one picture they can put there in one more tap.
 */
export async function sharePicture(
  drawn: Pick<DesignPageDrawOutput, 'data' | 'fileName' | 'mimeType'>,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new CantShare(W.phone.noSharing);
  const file = new File(Paths.cache, drawn.fileName);
  if (file.exists) file.delete();
  file.create();
  file.write(drawn.data, { encoding: 'base64' });
  await Sharing.shareAsync(file.uri, {
    mimeType: drawn.mimeType,
    UTI: drawn.mimeType === 'image/png' ? 'public.png' : 'public.jpeg',
    dialogTitle: W.phone.share,
  });
}
