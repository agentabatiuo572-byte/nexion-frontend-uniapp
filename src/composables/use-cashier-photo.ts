import { ref, type Ref } from 'vue';
import type { purchasePaymentCopy } from '@/lib/purchase-payment-copy';
import { toast } from '@/store/ui';

type CashierImageResult = 'saved' | 'permission-denied' | 'failed' | 'unavailable';

// #ifdef APP-PLUS
function requestLegacyAndroidWritePermission(): Promise<boolean> {
  const permission = 'android.permission.WRITE_EXTERNAL_STORAGE';
  return new Promise((resolve, reject) => {
    plus.android.requestPermissions([permission], result => resolve(result.granted.includes(permission)), reject);
  });
}

function saveAndroidCashierPhoto(path: string, name: string) {
  const android = plus.android;
  const invoke = (target: Parameters<PlusAndroid['invoke']>[0], method: string, ...args: unknown[]) =>
    android.invoke(target, method, ...args);
  const resolver = invoke(android.runtimeMainActivity(), 'getContentResolver');
  const images = invoke('android.provider.MediaStore$Images$Media', 'getContentUri', 'external_primary');
  const values = android.newObject('android.content.ContentValues');
  invoke(values, 'put', '_display_name', name);
  invoke(values, 'put', 'mime_type', 'image/png');
  invoke(values, 'put', 'relative_path', 'Pictures/UVEL');
  invoke(values, 'put', 'is_pending', '1');
  const photo = invoke(resolver, 'insert', images, values);
  if (!photo) throw new Error('Cashier image could not be added to MediaStore');

  try {
    const output = invoke(resolver, 'openOutputStream', photo);
    if (!output) throw new Error('Cashier image could not be opened for writing');
    try {
      const localPath = plus.io.convertLocalFileSystemURL(path).replace(/^file:\/\//, '');
      const file = android.newObject('java.io.File', localPath);
      const bytes = invoke('java.nio.file.Files', 'copy', invoke(file, 'toPath'), output);
      if (!(Number(bytes) > 0)) throw new Error('Cashier image was empty');
    } finally {
      invoke(output, 'close');
    }
    invoke(values, 'clear');
    invoke(values, 'put', 'is_pending', '0');
    if (invoke(resolver, 'update', photo, values, null, null) !== 1) {
      throw new Error('Cashier image could not be published');
    }
  } catch (error) {
    invoke(resolver, 'delete', photo, null, null);
    throw error;
  }
}
// #endif

export function useCashierPhoto(
  activeView: () => PlusWebviewWebviewObject | null,
  canSaveCashierImage: Readonly<Ref<boolean>>,
  copy: () => ReturnType<typeof purchasePaymentCopy>,
) {
  let savingCashierImage = false;

  async function saveCashierImage(): Promise<CashierImageResult> {
    // #ifdef APP-PLUS
    const view = activeView();
    const Bitmap = plus.nativeObj.Bitmap;
    if (!view || !Bitmap || !canSaveCashierImage.value || savingCashierImage) return 'unavailable';
    savingCashierImage = true;
    let bitmap: PlusNativeObjBitmap | undefined;
    const id = `uvel-cashier-${Date.now()}`;
    const path = `_doc/${id}.png`;
    try {
      const androidVersion = plus.os.name === 'Android'
        ? plus.android.importClass('android.os.Build$VERSION') as unknown as { SDK_INT: number }
        : null;
      const scopedGallery = !!androidVersion && androidVersion.SDK_INT >= 29;
      if (androidVersion && !scopedGallery && !await requestLegacyAndroidWritePermission()) return 'permission-denied';
      if (activeView() !== view || !canSaveCashierImage.value) return 'unavailable';
      const capture = bitmap = new Bitmap(id);
      await new Promise<void>((resolve, reject) => view.draw(capture, resolve, reject, { check: true }));
      await new Promise<void>((resolve, reject) => capture.save(path, { format: 'png' }, () => resolve(), reject));
      if (scopedGallery) {
        saveAndroidCashierPhoto(path, `${id}.png`);
        return 'saved';
      }
      try {
        await new Promise<void>((resolve, reject) => plus.gallery.save(path, () => resolve(), reject));
      } catch {
        // HTML5+ accepts the permission name as a string, though its declaration types the enum object.
        const galleryPermission = 'GALLERY' as unknown as PlusNavigatorPermissionNames;
        return plus.navigator.checkPermission(galleryPermission) === 'denied' ? 'permission-denied' : 'failed';
      }
      return 'saved';
    } catch {
      return 'failed';
    } finally {
      savingCashierImage = false;
      if (bitmap) {
        bitmap.clear();
        plus.io.resolveLocalFileSystemURL(path, entry => entry.remove(), () => {});
      }
    }
    // #endif
    // #ifndef APP-PLUS
    return 'unavailable';
    // #endif
  }

  const savingQr = ref(false);
  async function saveQr() {
    savingQr.value = true;
    try {
      const result = await saveCashierImage();
      if (result === 'unavailable') return;
      const feedback = {
        saved: ['success', copy().cashierImageSaved],
        'permission-denied': ['warn', copy().cashierAlbumPermissionDenied],
        failed: ['error', copy().cashierImageSaveFailed],
      } as const;
      const [kind, title] = feedback[result];
      // #ifdef APP-PLUS
      // Exception to 03 §3.5.1: the native cashier is above the page's DOM toast.
      if (activeView()) {
        plus.nativeUI.toast(title, { verticalAlign: 'center', duration: kind === 'success' ? 'short' : 'long' });
        return;
      }
      // #endif
      toast[kind](title);
    } finally {
      savingQr.value = false;
    }
  }

  return { saveCashierImage, savingQr, saveQr };
}
