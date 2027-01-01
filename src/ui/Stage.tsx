import { Component, Suspense, type ReactNode } from 'react';
/** Cadre de la 3D : message d'attente, et solution de repli si l'appareil ne sait pas l'afficher. */
class Guard extends Component<{ fallback: ReactNode; children: ReactNode }, { bad: boolean }> { state = { bad: false }; static getDerivedStateFromError() { return { bad: true }; } render() { return this.state.bad ? this.props.fallback : this.props.children; } }
const webgl = (() => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g; } catch { return false; } })();
export default function Stage({ children, fallback }: { children: ReactNode; fallback: ReactNode }) { return <div className="stage">{webgl ? <Guard fallback={fallback}><Suspense fallback={<p className="fallback">Chargement de la 3D…</p>}>{children}</Suspense></Guard> : fallback}</div>; }
