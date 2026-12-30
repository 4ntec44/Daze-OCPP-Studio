import JSZip from 'jszip';
import { GeneratedFile } from '../types/config';

export async function downloadIntegrationZip(
  files: GeneratedFile[],
  domain: string,
): Promise<void> {
  const zip = new JSZip();
  for (const file of files) {
    if (file.language === 'image' && file.assetUrl) {
      const response = await fetch(file.assetUrl);
      if (response.ok) {
        const buffer = await response.arrayBuffer();
        zip.file(file.path, buffer);
        continue;
      }
    }
    zip.file(file.path, file.content);
  }
  const blob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${domain || 'daze_hc_planner'}.zip`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadSingleFile(file: GeneratedFile): void {
  if (file.language === 'image' && file.assetUrl) {
    const link = document.createElement('a');
    link.href = file.assetUrl;
    link.download = file.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return;
  }
  const blob = new Blob([file.content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
