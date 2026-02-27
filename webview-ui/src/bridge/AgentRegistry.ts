/**
 * AgentRegistry — single source of truth for agent identity mapping.
 *
 * Tracks the bidirectional mapping between agent names (from AgentChattr)
 * and character IDs (from Pixel Agents), plus config metadata (color, label).
 *
 * Used by AgentChattrAdapter internally and exposed for UI queries
 * (agent names list, meta lookup by ID).
 */

export interface AgentConfig {
  color: string
  label: string
}

export interface AgentMeta {
  id: number
  name: string
  color: string | null
  label: string
  isAgent: boolean
}

export class AgentRegistry {
  /** Map agent name → Pixel Agents character ID */
  private nameToId = new Map<string, number>()
  /** Map character ID → agent name */
  private idToName = new Map<number, string>()
  /** Map agent name → config from the "agents" event */
  private configs = new Map<string, AgentConfig>()
  /** Set of agent names (from AgentChattr config, not humans) */
  private knownAgents = new Set<string>()
  /** Next character ID to assign */
  private nextId = 1

  /** Update the agent registry from an AgentChattr "agents" event. */
  setAgentConfigs(data: Record<string, AgentConfig>): void {
    this.configs.clear()
    this.knownAgents.clear()
    for (const [name, config] of Object.entries(data)) {
      this.configs.set(name, config)
      this.knownAgents.add(name)
    }
  }

  /** Get or create a character ID for a given agent/user name. */
  ensureId(name: string): number {
    const existing = this.nameToId.get(name)
    if (existing !== undefined) return existing

    const id = this.nextId++
    this.nameToId.set(name, id)
    this.idToName.set(id, name)
    return id
  }

  /** Check if a name has a character ID assigned. */
  hasName(name: string): boolean {
    return this.nameToId.has(name)
  }

  /** Get the character ID for a name, or undefined if not tracked. */
  getId(name: string): number | undefined {
    return this.nameToId.get(name)
  }

  /** Get the name for a character ID, or undefined if not tracked. */
  getName(id: number): string | undefined {
    return this.idToName.get(id)
  }

  /** Remove a name→id mapping. */
  remove(name: string): number | undefined {
    const id = this.nameToId.get(name)
    if (id === undefined) return undefined
    this.nameToId.delete(name)
    this.idToName.delete(id)
    return id
  }

  /** Check if a name is a known AI agent (vs. human user). */
  isKnownAgent(name: string): boolean {
    return this.knownAgents.has(name)
  }

  /** Get the config for a named agent, if registered. */
  getConfig(name: string): AgentConfig | undefined {
    return this.configs.get(name)
  }

  /** Get the list of known AI agent names (for @mention autocomplete). */
  getAgentNames(): string[] {
    return [...this.knownAgents]
  }

  /** Build the full meta object for a given name. */
  getMeta(name: string): AgentMeta | undefined {
    const id = this.nameToId.get(name)
    if (id === undefined) return undefined
    const config = this.configs.get(name)
    return {
      id,
      name,
      color: config?.color ?? null,
      label: config?.label ?? name,
      isAgent: this.knownAgents.has(name),
    }
  }

  /** Build meta for all currently tracked agents/users. */
  getAllMetas(): AgentMeta[] {
    const metas: AgentMeta[] = []
    for (const [name] of this.nameToId) {
      const meta = this.getMeta(name)
      if (meta) metas.push(meta)
    }
    return metas
  }

  /** Clear all state. */
  clear(): void {
    this.nameToId.clear()
    this.idToName.clear()
    this.configs.clear()
    this.knownAgents.clear()
    this.nextId = 1
  }
}
