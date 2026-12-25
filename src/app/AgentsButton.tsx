import { useEffect, useRef, useState } from 'react';
import type { AgentsInfo } from '../renderer/api';
import { FolderIcon } from './icons';

const hasApi = typeof window.api !== 'undefined';

/** The last two parts of a folder: enough to tell it apart in a line. */
const shortFolder = (folder: string): string => folder.split(/[\\/]/).filter(Boolean).slice(-2).join(folder.includes('\\') ? '\\' : '/');

type Way = 'prompt' | 'config' | 'command';
const WAYS: [Way, string][] = [
  ['prompt', 'Prompt'],
  ['config', 'Config file'],
  ['command', 'Command'],
];

const promptFor = (server: string): string =>
  `Add a local (stdio) MCP server named “cards” to your setup.

Command: node
Argument: ${server}

Keep the servers already there. Tell me if I need to restart you. Once it is connected, call list_projects to check that it works.`;

const configFor = (server: string): string => JSON.stringify({ mcpServers: { cards: { command: 'node', args: [server] } } }, null, 2);

/** Text to take elsewhere, with its own Copy. */
function Snippet({ name, text }: { name: string; text: string }): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);
  return (
    <div className="snippet">
      <header>
        <span>{name}</span>
        <button className={copied ? 'done' : ''} onClick={() => void navigator.clipboard.writeText(text).then(() => setCopied(true))} aria-label={`Copy the ${name.toLowerCase()}`}>
          <span aria-live="polite">{copied ? '✓ Copied' : 'Copy'}</span>
        </button>
      </header>
      <pre tabIndex={0}>{text}</pre>
    </div>
  );
}

/** "Agents" in the top bar: who is connected, the folder they work in and how to connect one. */
export function AgentsButton({ editing }: { editing: boolean }): React.JSX.Element {
  const [info, setInfo] = useState<AgentsInfo | null>(null);
  const [open, setOpen] = useState(false);
  const [way, setWay] = useState<Way>('prompt');
  /** The folder left behind by a choice made while the panel is open. */
  const [left, setLeft] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!hasApi) return;
    void window.api.agentsInfo().then((i) => i && setInfo(i));
    return window.api.onAgentsInfo(setInfo);
  }, []);

  useEffect(() => {
    if (!open) return setLeft(null);
    const outside = (e: PointerEvent): void => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);

  const change = async (to: () => Promise<AgentsInfo | null>): Promise<void> => {
    const before = info?.folder;
    const next = await to();
    if (!next) return;
    setInfo(next);
    if (before && next.folder !== before) setLeft(before);
  };

  const connected = info?.connected ?? [];
  const state = editing ? 'editing' : connected.length ? 'connected' : 'idle';
  const label = editing ? 'Agent editing' : connected.length > 1 ? `${connected.length} agents connected` : connected.length ? 'Agent connected' : 'Agents';

  return (
    <div
      className="agents"
      ref={box}
      onKeyDown={(e) => {
        if (!open || e.key !== 'Escape') return;
        e.stopPropagation();
        button.current?.focus();
        setOpen(false);
      }}
      onBlur={(e) => {
        const next = e.relatedTarget as Node | null;
        if (next && !e.currentTarget.contains(next)) setOpen(false);
      }}
    >
      <button ref={button} className={`agentsbutton ${state}`} aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        {state === 'idle' ? <FolderIcon /> : <i className="dot" aria-hidden="true" />}
        {label}
      </button>
      {open && info ? (
        <div className="agentspanel" role="dialog" aria-label="Agents">
          <section>
            <h3>Agents</h3>
            <p className="hint">AI agents create and edit projects in this folder.</p>
            {connected.map((name, i) => (
              <div className="agentrow" key={`${name}${i}`}>
                <i className="dot" aria-hidden="true" />
                <b>{name}</b>
                <span>Connected</span>
              </div>
            ))}
            <h4 className="field">Projects folder</h4>
            <div className={`folderbox ${left ? 'changed' : ''}`}>
              <FolderIcon />
              <span>{info.folder}</span>
            </div>
            <div className="choose">
              <button onClick={() => void change(() => window.api.chooseAgentsFolder())}>Choose folder…</button>
              <button disabled={info.isDefault} onClick={() => void change(() => window.api.useDefaultAgentsFolder())}>
                Use default
              </button>
            </div>
            <p className="note" aria-live="polite">
              {left ? <em>Projects in {shortFolder(left)} stay there.</em> : null}
              The project you opened last stays editable.{left ? '' : ' No files are moved.'}
            </p>
          </section>
          <section>
            <h4>Connect an agent</h4>
            <p className="hint">Works with any agent that supports local MCP servers.</p>
            <div className="seg" role="group" aria-label="How to connect">
              {WAYS.map(([id, name]) => (
                <button key={id} aria-pressed={way === id} onClick={() => setWay(id)}>
                  {name}
                </button>
              ))}
            </div>
            {way === 'prompt' ? (
              <>
                <p>Paste this into your agent and let it connect itself:</p>
                <Snippet key="prompt" name="Prompt" text={promptFor(info.server)} />
                <p className="note">For agents that can edit their own settings. Others: use Config file.</p>
              </>
            ) : way === 'config' ? (
              <>
                <p>Add this to your agent’s MCP config file, then restart it:</p>
                <Snippet key="config" name="JSON" text={configFor(info.server)} />
                <p className="note">Already have servers there? Add only the “cards” entry.</p>
              </>
            ) : (
              <>
                <p>If your agent asks for a command, add a local (stdio) server:</p>
                <p className="servername">
                  <span>Name</span> <code>cards</code>
                </p>
                <Snippet key="command" name="Command" text={`node "${info.server}"`} />
              </>
            )}
          </section>
          <footer>Needs Node 20 or newer on this computer.</footer>
        </div>
      ) : null}
    </div>
  );
}
