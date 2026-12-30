import type { KeyboardEvent, ReactNode } from 'react'
import { CatDrawing, HouseDrawing, RobotDrawing } from './Icons'

const EXAMPLES = [
  { text: 'a small house with a red roof', drawing: <HouseDrawing /> },
  { text: 'a friendly robot waving', drawing: <RobotDrawing /> },
  { text: 'a white cat', drawing: <CatDrawing /> },
]

type PromptCardProps = {
  title: string
  label: string // tells what to write
  placeholder: string
  text: string
  onText: (text: string) => void
  button: string
  buttonClass: string
  canSend: boolean // false while the AI is working
  onSend: () => void
  children?: ReactNode // extra things under the button
}

// A card with a text box and a button. Both cards in the sidebar use it.
function PromptCard(props: PromptCardProps) {
  const canClick = props.canSend && props.text.trim() !== ''

  // Enter sends the text, and Shift+Enter makes a new line.
  function handleKey(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (canClick) props.onSend()
  }

  return (
    <section className="card">
      <h2>{props.title}</h2>
      <label>
        {props.label}
        <textarea
          rows={3}
          maxLength={500}
          placeholder={props.placeholder}
          value={props.text}
          onChange={(event) => props.onText(event.target.value)}
          onKeyDown={handleKey}
        />
      </label>
      <button className={props.buttonClass} disabled={!canClick} onClick={props.onSend}>
        {props.button}
      </button>
      {props.children}
    </section>
  )
}

type Props = {
  prompt: string
  onPrompt: (text: string) => void
  change: string
  onChange: (text: string) => void
  running: 'generate' | 'edit' | null
  hasModel: boolean
  loading: boolean
  error: string
  onGenerate: () => void
  onApply: () => void
}

export default function Sidebar(props: Props) {
  const { running } = props

  return (
    <aside className="sidebar">
      {props.error && (
        <p className="error" role="alert">
          {props.error}
        </p>
      )}
      <PromptCard
        title="Create"
        label="Describe anything in plain English"
        placeholder="a black SUV with a wheel on its roof"
        text={props.prompt}
        onText={props.onPrompt}
        button={running === 'generate' ? 'Generating...' : 'Generate'}
        buttonClass="primary"
        canSend={!props.loading && running === null}
        onSend={props.onGenerate}
      >
        <div className="examples">
          <span>Try an example</span>
          {EXAMPLES.map((example) => (
            // A tile only fills the text box. It never asks the AI by itself.
            <button
              key={example.text}
              disabled={running !== null}
              onClick={() => props.onPrompt(example.text)}
            >
              {example.drawing}
              {example.text}
            </button>
          ))}
        </div>
      </PromptCard>
      <PromptCard
        title="Ask for a change"
        label="Describe a change to the current model"
        placeholder="make the roof blue"
        text={props.change}
        onText={props.onChange}
        button={running === 'edit' ? 'Applying...' : 'Apply'}
        buttonClass=""
        canSend={props.hasModel && running === null}
        onSend={props.onApply}
      />
    </aside>
  )
}
