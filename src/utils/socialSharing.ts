import type { SocialPostImage } from './socialPost';

/** Build files synchronously so the share call retains the button's user activation. */
export function socialPhotoFiles(images: SocialPostImage[]): File[] {
  return images.map((image, index) => {
    const encoded = image.image.split(',')[1];
    const bytes = Uint8Array.from(atob(encoded), (character) => character.charCodeAt(0));
    const label = image.name.normalize('NFKD').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'route';
    return new File([bytes], `${String(index + 1).padStart(2, '0')}-${label}.jpg`, { type: 'image/jpeg' });
  });
}

export function downloadSocialPhoto(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url; link.download = file.name;
  document.body.appendChild(link); link.click(); link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60000);
}
