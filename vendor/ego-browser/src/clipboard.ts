// Changed for AceDeck: the clipboard belongs to the user, so the SDK does not
// touch it. The original reads and writes it with OS tools.
export async function withTemporaryClipboardText<T>(
  _content: unknown,
  _action: () => Promise<T>,
): Promise<T> {
  throw new Error("The clipboard is not available here.");
}
