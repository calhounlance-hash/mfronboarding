"""Entrata go-live readiness snapshot (read-only).

Runs only get* calls through api.py and writes a JSON file the tracker web app
can load. It records counts and yes/no checks only: no resident names, phones,
emails or lease details are saved.

Usage:  python3 golive_snapshot.py [out.json] [propertyId ...]
Also writes out_rows.json: rows to paste into the tracker's hidden _EntrataSnapshot tab (A2:D).
Default: the properties in GOLIVE_PROPERTIES below.
"""
import json, sys, datetime, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import api

# Properties going through Entrata implementation: Entrata property ID -> tracker tab name.
# Update as sites are added.
GOLIVE_PROPERTIES = {
    "100198922": "Bethune Lofts",
    "100198765": "Stone Mountain",      # Entrata name: Brown Village
    "100197317": "124 Dorchester St",
    "100197318": "849 East Broadway",
    "100197319": "Washington Arms",
}

# Entrata Go-Live Guide: places with their own screening laws (needs a screening consult).
SCREENING_CITIES = {("MONTGOMERY COUNTY", "MD"), ("PHILADELPHIA", "PA"), ("SEATTLE", "WA"),
    ("MINNEAPOLIS", "MN"), ("BERKELEY", "CA"), ("OAKLAND", "CA"), ("CINCINNATI", "OH"),
    ("PORTLAND", "OR"), ("DETROIT", "MI"), ("NEW YORK", "NY"), ("WASHINGTON", "DC"),
    ("NEWARK", "NJ")}
SCREENING_STATES = {"NY", "NJ", "CO", "DC"}
COOK_COUNTY_CITIES = {"CHICAGO", "EVANSTON", "CICERO", "OAK PARK", "SKOKIE", "SCHAUMBURG"}
ENTRATA_DEFAULT_TERM_IDS = {1, 2, 3, 4, 5, 6}  # stock terms on a new shell property


def screening_flag(city, state):
    c, s = (city or "").upper(), (state or "").upper()
    if (c, s) in SCREENING_CITIES or s in SCREENING_STATES:
        return True
    if s == "IL" and c in COOK_COUNTY_CITIES:
        return True
    if s == "MD":
        return None  # check county (Montgomery County)
    return False


def check(pid):
    out = {"propertyId": pid, "checks": {}}
    r = api.call("properties", "getProperties", {"propertyIds": pid})
    props = api.as_list(r.get("response", {}).get("result", {}).get("PhysicalProperty", {}).get("Property"))
    if not props:
        out["inEntrata"] = False
        return out
    p = props[0]
    addr = p.get("Address", {})
    out.update(inEntrata=True, name=p.get("MarketingName"), city=addr.get("City"), state=addr.get("State"))
    hours = api.as_list((p.get("PropertyHours") or {}).get("OfficeHours", {}).get("OfficeHour"))
    terms = api.as_list((p.get("LeaseTerms") or {}).get("LeaseTerm"))
    term_ids = {int(t.get("Id", 0)) for t in terms}
    c = out["checks"]
    c["yearBuilt"] = bool(p.get("YearBuilt"))
    c["officeHours"] = len(hours) > 0
    c["propertyEmail"] = bool(addr.get("Email"))
    c["website"] = bool(p.get("webSite"))
    c["descriptions"] = bool(p.get("LongDescription")) and bool(p.get("ShortDescription"))
    c["leaseTermStructure"] = bool(terms) and not term_ids <= ENTRATA_DEFAULT_TERM_IDS

    u = api.call("propertyunits", "getPropertyUnits", {"propertyIds": pid})
    up = api.as_list(u.get("response", {}).get("result", {}).get("properties", {}).get("property"))
    units = int(up[0].get("unitCount", 0)) if up else 0
    out["unitCount"] = units
    c["unitsLoaded"] = units > 0

    f = api.call("properties", "getFloorPlans", {"propertyId": pid})
    fps = api.as_list(f.get("response", {}).get("result", {}).get("FloorPlans", {}).get("FloorPlan") if isinstance(f.get("response", {}).get("result", {}).get("FloorPlans"), dict) else None)
    out["floorPlanCount"] = len(fps)
    c["floorPlans"] = len(fps) > 0

    l = api.call("leases", "getLeases", {"propertyId": pid, "leaseStatusTypeIds": "4,5"})
    leases = api.as_list(l.get("response", {}).get("result", {}).get("leases", {}).get("lease") if isinstance(l.get("response", {}).get("result", {}).get("leases"), dict) else None)
    out["currentLeaseCount"] = len(leases)
    c["leasesInEntrata"] = len(leases) > 0

    out["screeningConsultNeeded"] = screening_flag(out["city"], out["state"])
    out["floridaInsuranceQuestion"] = (out["state"] or "").upper() == "FL"
    return out


def main():
    args = sys.argv[1:]
    path = args[0] if args and args[0].endswith(".json") else "golive_snapshot.json"
    ids = [a for a in args if not a.endswith(".json")] or list(GOLIVE_PROPERTIES)
    props = [check(pid) for pid in ids]
    for p in props:
        p["tab"] = GOLIVE_PROPERTIES.get(p["propertyId"], p.get("name"))
    snap = {"generatedAt": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "source": "Entrata API (read-only get* calls)",
            "properties": props}
    with open(path, "w") as fh:
        json.dump(snap, fh, indent=2)
    # Rows for the tracker's hidden _EntrataSnapshot tab: Tab | Entrata property ID | Snapshot JSON | Generated at
    rows = [[p["tab"], p["propertyId"], json.dumps(p), snap["generatedAt"]] for p in props]
    with open(path.replace(".json", "_rows.json"), "w") as fh:
        json.dump(rows, fh)
    print(json.dumps(snap, indent=2))


if __name__ == "__main__":
    main()
