export const Emphasis = ({ text }: { readonly text: string }) =>
  text.split("*").map((part, index) =>
    index % 2 === 1 ? (
      <strong key={`${part}-${String(index)}`} className="font-medium text-ink-primary">
        {part}
      </strong>
    ) : (
      part
    ),
  );
