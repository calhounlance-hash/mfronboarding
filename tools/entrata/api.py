"""Read-only Entrata API helper for the Onboarding/Offboarding project.
LC's rule: GET-style methods only. This helper refuses any method not starting with "get".
The proxy injects the API key for apis.entrata.com; never put a key here.
Never save resident names, phones or emails from responses to shared files.
"""
import json, subprocess
BASE = "https://apis.entrata.com/ext/orgs/homerivergroup/v1/"

def call(service, method, params=None, version="r1"):
    if not method.startswith("get"):
        raise ValueError("read-only: only get* methods are allowed")
    body = json.dumps({"auth": {"type": "apikey"}, "requestId": "1",
                       "method": {"name": method, "version": version, "params": params or {}}})
    out = subprocess.run(["curl", "-sS", "-X", "POST", BASE + service, "-H",
                          "Content-Type: application/json", "-d", body],
                         capture_output=True, text=True, check=True)
    return json.loads(out.stdout)

def as_list(x):
    return x if isinstance(x, list) else ([] if x is None else [x])

# Property IDs for sites tracked in this project (from getProperties, 2026-11-17)
PROPERTY_IDS = {
    "145 Main & 32-36.5 Oak": 100182283,
    "463 State Street": 100182284,
    "Alverton Townhomes": 100176428,
    "Dawkins Gardens": 100176429,
    "Robinson Gardens": 100165014,
    "Seegar Townhomes (1512, parent)": 100165015,
    "1508 Seegar (child of Seegar Townhomes)": 100172403,
    # 124 Dorchester St and 849 East Broadway are not in Entrata yet.
}

# Recipes validated against the emailed Master Rent Roll on 2026-11-17:
# Units/status:  call("propertyunits","getPropertyUnits",{"propertyIds":"<id>"})  (web-visible units only)
# Leases+rent:   call("leases","getLeases",{"propertyId":"<id>","leaseStatusTypeIds":"4,5",
#                     "includeCharge":"1","includeLeaseHistory":"1"})
#                includeLeaseHistory is required, or month-to-month leases lose their rent charge.
# Balances:      call("artransactions","getLeaseArTransactions",{"propertyId":"<id>"})
#                Resident ledger "balance" matches the rent roll; also returns past residents.
