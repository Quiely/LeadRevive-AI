import { useCallback, useEffect, useRef, useState } from "react";
import {
  formatPounds, formatRegistration, parsePounds, priceDrop,
} from "../../../src/shared/vehicle.ts";
import type { Repo } from "../data/repo.ts";
import type { Lead, WorkspaceSummary } from "../data/types.ts";
import {
  Back, Badge, Empty, ErrorBox, Loading, formatDate, useLoad,
} from "./UI.tsx";
import "./Cars.css";

type Car = Awaited<ReturnType<Repo["vehicles"]>>[number];

interface CarsProps {
  repo: Repo;
  ws: WorkspaceSummary;
  revision: number;
  back: () => void;
  open: (leadId: string) => void;
  focusKey: string | null;
}

const stated = (value: string | undefined) => value === "Unspecified" ? "" : value;

function Buyer({ lead, askingPrice, enquiryPrice, open }: {
  lead: Lead;
  askingPrice: string | null;
  enquiryPrice: string | undefined;
  open: (leadId: string) => void;
}) {
  const { budget } = lead.details;
  const partExchange = stated(lead.details.partExchange);
  const finance = stated(lead.details.finance);
  const drop = priceDrop(enquiryPrice, askingPrice);
  const amount = parsePounds(budget);
  const price = parsePounds(askingPrice);
  const meetsPrice = amount !== null && price !== null && amount >= price;

  return (
    <li className="car-buyer">
      <div className="stack buyer-info">
        <div className="actions">
          <h3>{lead.name}</h3>
          <Badge value={lead.status} />
        </div>
        <small>Received {formatDate(lead.receivedAt)}</small>
        {drop !== null && (
          <strong className="price-drop">
            Price down {formatPounds(String(drop))} since they enquired
          </strong>
        )}
        {(budget || partExchange || finance) && (
          <dl className="buyer-facts">
            {budget && (
              <div>
                <dt>Budget</dt>
                <dd>
                  {formatPounds(budget)}
                  {meetsPrice && (
                    <small className="budget-match">At or above asking price</small>
                  )}
                </dd>
              </div>
            )}
            {partExchange && (
              <div><dt>Part exchange</dt><dd>{partExchange}</dd></div>
            )}
            {finance && <div><dt>Finance</dt><dd>{finance}</dd></div>}
          </dl>
        )}
      </div>
      <button type="button" className="ghost"
        aria-label={`Open enquiry for ${lead.name}`} onClick={() => open(lead.id)}>
        Open enquiry
      </button>
    </li>
  );
}

function CarGroup({ car, people, focused, initiallyOpen, open }: {
  car: Car;
  people: Lead[];
  focused: boolean;
  initiallyOpen: boolean;
  open: (leadId: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [expanded, setExpanded] = useState(initiallyOpen || focused);

  useEffect(() => {
    if (focused) {
      setExpanded(true);
      heading.current?.focus();
    }
  }, [focused]);

  const registration = car.registration
    ? formatRegistration(car.registration) : null;
  const name = car.vehicle || registration || car.stockRef || "Vehicle enquiry";

  return (
    <article className={`panel car-group${focused ? " car-focused" : ""}`}>
      <div className="row car-heading">
        <h2 tabIndex={-1} ref={heading}>{name}</h2>
        {car.askingPrice && (
          <strong className="car-price">
            <small>Asking price </small>{formatPounds(car.askingPrice)}
          </strong>
        )}
      </div>
      {(registration || car.stockRef) && (
        <div className="actions car-identifiers">
          {registration && (
            <span className="car-registration">
              <span className="sr-only">Registration </span>{registration}
            </span>
          )}
          {car.stockRef && <small>Stock ref {car.stockRef}</small>}
        </div>
      )}
      {car.matchedBy === "name" && people.length > 1 && (
        <small className="block car-match">
          Matches by name only. Check these enquiries are for the same car.
        </small>
      )}
      {car.sold && (
        <div className="notice attention">
          One enquiry is marked won. These people were still interested.
        </div>
      )}
      <details open={expanded}
        onToggle={event => setExpanded(event.currentTarget.open)}>
        <summary>
          {people.length === 1 ? "1 person interested" : `${people.length} people interested`}
        </summary>
        <ul>
          {people.map(lead => (
            <Buyer key={lead.id} lead={lead} askingPrice={car.askingPrice}
              enquiryPrice={car.enquiryPrices[lead.id]} open={open} />
          ))}
        </ul>
      </details>
    </article>
  );
}

function searchable(value: string | null) {
  return (value ?? "").toLowerCase().replace(/\s+/g, "");
}

export function Cars({ repo, ws, revision, back, open, focusKey }: CarsProps) {
  const [search, setSearch] = useState("");
  const load = useCallback(async () => {
    const [cars, leads] = await Promise.all([
      repo.vehicles(ws.id),
      repo.listLeads(ws.id),
    ]);
    const byId = new Map(leads.map(lead => [lead.id, lead]));
    const groups = cars.map(car => {
      const people = car.leadIds.flatMap(id => {
        const lead = byId.get(id);
        if (!lead || lead.optedOut || lead.status === "won" || lead.status === "lost") {
          return [];
        }
        return [lead];
      });
      return { car, people };
    }).filter(group => group.people.length > 0);
    return { workspaceId: ws.id, groups };
  }, [repo, ws.id]);
  const { data, error, loading, retry } = useLoad(load, revision);

  useEffect(() => {
    setSearch("");
  }, [ws.id, focusKey]);

  const groups = data?.workspaceId === ws.id ? data.groups : undefined;
  const query = searchable(search);
  const matches = (groups ?? []).filter(({ car, people }) =>
    !query ||
    [car.vehicle, car.registration, car.stockRef].some(value =>
      searchable(value).includes(query)
    ) ||
    people.some(lead => searchable(lead.name).includes(query))
  );
  const focused = matches.find(group => group.car.key === focusKey);
  const rest = matches.filter(group => group !== focused);

  return (
    <div className="stack cars-page">
      <Back onClick={back} />
      <div className="page-heading">
        <h1>Interested buyers</h1>
        <p>See who has asked about each car.</p>
      </div>
      <label>
        Search cars and buyers
        <input type="search" value={search}
          placeholder="Car, registration, stock ref or buyer"
          onChange={event => setSearch(event.target.value)} />
      </label>
      <small>
        Only people with open enquiries who haven't opted out are shown.
        Contact them about the car they asked about, not general marketing. Telling someone about a
        price drop can count as marketing, so check you have permission and include a way to opt out.
      </small>
      <div className="stack" aria-busy={loading}>
        {error && <ErrorBox message={error} retry={retry} />}
        {!error && !groups && <Loading label="Finding interested buyers…" />}
        {!error && groups && (
          <>
            {loading && <Loading label="Refreshing…" />}
            {!groups.length
              ? <Empty>
                  <strong>No open vehicle enquiries yet</strong>
                  <p>Cars will appear here when an open enquiry includes vehicle details.</p>
                </Empty>
              : !matches.length
                ? <Empty>
                    <strong>No matching cars or buyers</strong>
                    <p>Try a shorter name or check the registration.</p>
                    <button type="button" className="ghost" onClick={() => setSearch("")}>
                      Clear search
                    </button>
                  </Empty>
                : <>
                    {focusKey && !focused && !query && (
                      <p role="status">This car no longer has open enquiries to show.</p>
                    )}
                    {focused && (
                      <CarGroup key={focused.car.key} {...focused}
                        focused initiallyOpen open={open} />
                    )}
                    {rest.map((group, index) => (
                      <CarGroup key={group.car.key} {...group}
                        focused={false} initiallyOpen={index < 3} open={open} />
                    ))}
                  </>}
          </>
        )}
      </div>
    </div>
  );
}
