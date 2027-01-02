import { dispatch, useRestaurant } from '../store/restaurant';
import { NumberField } from './OwnerPage';
export default function SettingsPage() {
  const c = useRestaurant((x) => x.state.settings), demo = useRestaurant((x) => x.state.demo), set = (key: string) => (value: unknown) => dispatch({ type: 'setting', key, value });
  const field = (id: string, label: string, value: number, key: string, min: number, max: number) => <label htmlFor={id}>{label}<NumberField id={id} label={label} value={value} min={min} max={max} save={set(key)} /></label>;
  return <div className="two"><div className="pan"><h2>Alertes</h2>{field('s-delay', "Minutes avant l'alerte", c.delay, 'delay', 1, 30)}{field('s-esc', 'Minutes de plus avant de prévenir le responsable', c.escalate, 'escalate', 1, 30)}<label className="sw"><input type="checkbox" checked={c.sound} onChange={(e) => set('sound')(e.target.checked)} /> Son à chaque alerte</label></div>
    <div className="pan"><h2>Durée moyenne d'un repas</h2><p className="soft sm">En minutes. Ces valeurs s'ajustent un peu à chaque départ et servent à estimer les libérations.</p>{['1 à 2 personnes', '3 à 4 personnes', '5 personnes et plus'].map((n, i) => <div key={n}>{field(`s-m${i}`, n, c.mealMinutes[i], `meal${i}`, 10, 300)}</div>)}</div>
    <div className="pan"><h2>Restaurant</h2><label>Devise<select id="s-cur" value={c.currency} onChange={(e) => set('currency')(e.target.value)}>{['€', 'CHF', '$', 'DT', 'DH', 'DA'].map((x) => <option key={x}>{x}</option>)}</select></label>{field('s-ticket', 'Ticket moyen par personne', c.ticket, 'ticket', 1, 9999)}<button className="ghost" onClick={() => dispatch({ type: 'reset' })}>{demo ? 'Recommencer avec une salle vide' : 'Vider la salle et recommencer le service'}</button></div></div>;
}
