/*
 * Copyright: (c) 2024, Alex Kaul
 * GNU General Public License v3.0 or later (see COPYING or https://www.gnu.org/licenses/gpl-3.0.txt)
 */

import { AiSetupProblem } from '@common/base/webpageAi';

export interface AiToolResult {
  text: string;
  isError: boolean;
  /** PNG pictures, in base64. */
  images: readonly string[];
}

export interface AiTool {
  name: string;
  description: string;
  /** JSON Schema of its arguments. */
  inputSchema: object;
  run: (args: Record<string, unknown>) => Promise<AiToolResult>;
}

export interface AiTurnResult {
  error?: string;
  stopped?: boolean;
}

/** One conversation with an AI program on this computer. */
export interface AiAgent {
  /** Resolves when the AI is done with it. */
  prompt: (text: string) => Promise<AiTurnResult>;
  /** Ends the turn that runs. */
  interrupt: () => void;
  close: () => void;
  /** False once the program ended. */
  isRunning: () => boolean;
}

export interface AiAgentOptions {
  system: string;
  tools: readonly AiTool[];
  onText: (text: string) => void;
}

/** An AI program the user has: Claude Code now, and the place where another one goes. */
export interface AiAgentProvider {
  /** Null: ready to use. */
  check: () => Promise<AiSetupProblem | null>;
  start: (options: AiAgentOptions) => Promise<AiAgent>;
}
