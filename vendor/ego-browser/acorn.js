/** Stands in for the `acorn` package: the SDK catches this and goes on without the place of the error. */
export function parse() {
  throw new SyntaxError('No parser');
}
