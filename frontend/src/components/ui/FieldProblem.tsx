/** What the server said about an answer, under its field; nothing when it's fine. */
export function FieldProblem({ id, problem }: { id?: string; problem: string | undefined }) {
  if (!problem) return null;
  return (
    <p id={id} role="alert" className="mt-1.5 text-xs font-medium text-destructive">
      {problem}
    </p>
  );
}
