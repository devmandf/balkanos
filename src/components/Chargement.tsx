/*
  Animation de chargement posée par-dessus une image ou une vidéo qui n'est pas encore prête :
  un reflet qui balaie le cadre + un anneau gris dont l'arc rouge tourne.
  Elle s'efface en douceur dès que le média est prêt.
*/
export default function Chargement({
  visible,
  petit = false,
  fond = true,
}: {
  visible: boolean
  petit?: boolean
  /** Faux : seulement l'anneau, sans fond ni reflet (dans le lecteur, pour garder les boutons visibles). */
  fond?: boolean
}) {
  const taille = petit ? 18 : 34
  return (
    <span
      aria-hidden={!visible}
      role={visible ? 'status' : undefined}
      aria-label={visible ? 'Chargement…' : undefined}
      className={`${fond ? 'chargement' : ''} pointer-events-none absolute inset-0 z-[1] flex items-center justify-center transition-opacity duration-300 ${
        visible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      {visible && (
        <span
          className="chargement-anneau"
          style={{ width: taille, height: taille, borderWidth: petit ? 2 : 3 }}
        />
      )}
    </span>
  )
}
