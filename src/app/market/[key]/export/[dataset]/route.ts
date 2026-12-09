import { ObjectId } from "mongodb";
import { keyIsValid } from "@/lib/market/access";
import { csvResponse, csvStream } from "@/lib/market/csv";
import { CITY_COLUMNS, GAME_COLUMNS, RUN_COLUMNS, SNAPSHOT_COLUMNS, VENUE_COLUMNS } from "@/lib/market/exportColumns";
import { istIsoDay } from "@/lib/market/format";
import { CITY_SORTS, VENUE_SORTS, parseGameQuery, parseGroupQuery, type SearchParams } from "@/lib/market/params";
import { cityRows, streamGames, streamRuns, streamSnapshots, venueRows } from "@/lib/market/queries";

/* CSV exports. Each takes the same query string as the table it sits under and runs
   the same filter, so the file holds every row the table describes, not one page. */

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "X-Robots-Tag": "noindex" } });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ key: string; dataset: string }> },
): Promise<Response> {
  const { key, dataset } = await params;
  if (!keyIsValid(key)) return notFound();

  const sp: SearchParams = Object.fromEntries(new URL(request.url).searchParams);
  const name = (what: string) => `sportssocial-${what}-${istIsoDay()}.csv`;

  switch (dataset) {
    case "games":
      return csvResponse(name("games"), csvStream(GAME_COLUMNS, await streamGames(parseGameQuery(sp))));
    case "snapshots": {
      const game = typeof sp.game === "string" && /^[a-f\d]{24}$/i.test(sp.game) ? sp.game : undefined;
      const rows = await streamSnapshots(game ? { gameId: new ObjectId(game) } : parseGameQuery(sp));
      return csvResponse(name(game ? `history-${game}` : "history"), csvStream(SNAPSHOT_COLUMNS, rows));
    }
    case "venues":
      return csvResponse(name("venues"), csvStream(VENUE_COLUMNS, await venueRows(parseGroupQuery(sp, VENUE_SORTS, "upcoming"))));
    case "cities":
      return csvResponse(name("cities"), csvStream(CITY_COLUMNS, await cityRows(parseGroupQuery(sp, CITY_SORTS, "upcoming"))));
    case "runs":
      return csvResponse(name("runs"), csvStream(RUN_COLUMNS, await streamRuns()));
    default:
      return notFound();
  }
}
