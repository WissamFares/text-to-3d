// Shown over the 3D view while the AI works. The CSS makes the blocks stack up.
export default function Building() {
  return (
    <div className="card building" role="status">
      <div className="blocks" aria-hidden="true">
        <span />
        <span />
        <span />
        <span />
      </div>
      <p>Building your model, this can take up to a minute</p>
    </div>
  )
}
