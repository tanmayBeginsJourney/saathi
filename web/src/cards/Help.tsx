import { Slip, type Ctx } from './parts';

/** What Saathi can do: six abilities, each with a sentence that sends itself when tapped. */
export function HelpSlip({ ctx }: { ctx: Ctx }) {
  const { s } = ctx;
  return (
    <Slip kind="help" title={s.whatCan} undoLabel={s.undo}>
      <ul className="abilities">
        {s.abilities.map((a) => (
          <li key={a.name}>
            <button type="button" className="ability" onClick={() => ctx.say(a.example)}>
              <span className="ability-name">{a.name}</span>{' '}
              <span className="ability-example">“{a.example}”</span>
            </button>
          </li>
        ))}
      </ul>
    </Slip>
  );
}
