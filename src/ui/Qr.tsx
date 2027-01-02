import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { onClaude } from '../services/claude';
/** Adresse publique de la page, à imprimer dans les QR codes. Sur claude.ai la page tourne dans un cadre : l'adresse est donnée au build. */
export const pageUrl = (hash: string) => ((onClaude() ? import.meta.env.VITE_PAGE_URL : '') || location.href.split('#')[0]) + '#' + hash;
export function QrCard({ hash, title, text }: { hash: string; title: string; text: string }) {
  const url = pageUrl(hash), svg = useMemo(() => { const q = qrcode(0, 'M'); q.addData(url); q.make(); return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true }); }, [url]);
  return <><div className="qr"><div dangerouslySetInnerHTML={{ __html: svg }} /><b style={{ fontSize: 26, lineHeight: 1.1 }}>{title}</b><span>{text}</span></div>
    <p className="soft sm">{onClaude() ? 'Touchez d\'abord « Relier un téléphone », puis scannez avec un téléphone connecté au même compte Claude.' : ['localhost', '127.0.0.1'].includes(location.hostname) ? "Pour scanner ce code, ouvrez l'application avec l'adresse réseau affichée au démarrage du serveur, pas « localhost »." : 'Le téléphone doit pouvoir joindre ce serveur, par exemple sur le même Wi-Fi.'}</p></>;
}
