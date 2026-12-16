import { Icon } from "../components/Icon";
import { useHub } from "./context";
import { fa, type Lesson } from "./model";
import { HubLink } from "./ui";

export function DayStrip({ days, lessons }: { days: number; lessons?: Record<string, Lesson> }) {
  const { route } = useHub();
  const selected = Math.min(route.day, days);
  const first = selected - ((selected - 1) % 7);
  const count = Math.min(7, days - first + 1);
  return (
    <nav className="ph-days" aria-label="روزهای چالش">
      {first > 1 && (
        <HubLink to={{ ...route, day: first - 7 }} aria-label="هفتهٔ قبل">
          <Icon name="right" />
        </HubLink>
      )}
      {Array.from({ length: count }, (_, i) => {
        const day = first + i;
        return (
          <HubLink
            key={day}
            to={{ ...route, screen: lessons ? "session" : "day", day }}
            aria-label={"روز " + fa(day)}
            aria-current={!lessons && selected === day ? "step" : undefined}
            data-active={lessons ? !!lessons[day]?.title : undefined}
          >
            {lessons ? <>روز {fa(day)}<Icon name={lessons[day]?.title ? "calendar-check" : "camera"}/>
              <small>{lessons[day]?.title || "آپلود ویدئو"}</small></> : <><b>{fa(day)}</b>روز {fa(day)}</>}
          </HubLink>
        );
      })}
      {days - first >= 7 && (
        <HubLink to={{ ...route, day: first + 7 }} aria-label="هفتهٔ بعد">
          <Icon name="left" />
        </HubLink>
      )}
    </nav>
  );
}
