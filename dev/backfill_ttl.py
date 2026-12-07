"""One-off backfill: stamp expires_at on prod rows written before TTL existed.

DynamoDB deletes items whose expires_at epoch-seconds value is in the past.
The Lambda sets expires_at on every write (backend/state_store.py); this
script covers rows that predate the attribute.

Dry-run by default; pass --apply to write:

    python dev/backfill_ttl.py          # preview rows to update
    python dev/backfill_ttl.py --apply  # stamp missing expires_at

Requires boto3 (pip install boto3) and AWS credentials with dynamodb:Scan,
dynamodb:UpdateItem, and dynamodb:DescribeTimeToLive on the table.
"""

import argparse
import os
import sys
import time
from datetime import datetime, timezone

TTL_ATTRIBUTE = "expires_at"


def _parse_args():
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument(
        "--table",
        default=os.environ.get("TABLE_NAME", "barons-of-sol-state"),
        help="DynamoDB table name (default: TABLE_NAME env or barons-of-sol-state)",
    )
    parser.add_argument(
        "--region",
        default=os.environ.get("AWS_REGION", os.environ.get("AWS_DEFAULT_REGION", "us-east-1")),
        help="AWS region (default: AWS_REGION/AWS_DEFAULT_REGION env or us-east-1)",
    )
    parser.add_argument(
        "--days",
        type=int,
        default=90,
        help="days until expiry, from now (default: 90)",
    )
    parser.add_argument(
        "--apply",
        action="store_true",
        help="write updates; without it the script only reports",
    )
    return parser.parse_args()


def _check_ttl_status(client, table):
    status = client.describe_time_to_live(TableName=table)["TimeToLiveDescription"]
    state = status.get("TimeToLiveStatus", "DISABLED")
    attr = status.get("AttributeName")
    print(f"Table TTL status: {state}" + (f" (attribute: {attr})" if attr else ""))
    if state == "ENABLED":
        if attr != TTL_ATTRIBUTE:
            print(f"WARNING: TTL is enabled on '{attr}', not '{TTL_ATTRIBUTE}'.")
    else:
        print(
            "WARNING: TTL is not enabled on this table. Rows will not expire\n"
            "until the stack is redeployed (aws-template.yaml now enables it)."
        )


def _scan_rows(client, table):
    """Yield items holding only pk and expires_at across the whole table."""
    paginator = client.get_paginator("scan")
    for page in paginator.paginate(
        TableName=table,
        ProjectionExpression="pk, #e",
        ExpressionAttributeNames={"#e": TTL_ATTRIBUTE},
    ):
        yield from page.get("Items", [])


def main():
    args = _parse_args()
    try:
        import boto3
    except ImportError:
        sys.exit("boto3 is required: pip install boto3")

    client = boto3.client("dynamodb", region_name=args.region)
    _check_ttl_status(client, args.table)

    expires_at = int(time.time()) + args.days * 24 * 60 * 60
    expiry_date = datetime.fromtimestamp(expires_at, timezone.utc).strftime("%Y-%m-%d")
    print(f"New {TTL_ATTRIBUTE} value: {expires_at} ({expiry_date} UTC, +{args.days} days)")

    stale = [item for item in _scan_rows(client, args.table)
             if TTL_ATTRIBUTE not in item]
    total = len(stale)
    print(f"Rows needing an update: {total}")

    if not args.apply:
        if total:
            print("Dry run — re-run with --apply to write these changes.")
        return

    updated = skipped = 0
    for item in stale:
        try:
            client.update_item(
                TableName=args.table,
                Key={"pk": item["pk"]},
                UpdateExpression="SET #e = :expires",
                ConditionExpression="attribute_not_exists(#e)",
                ExpressionAttributeNames={"#e": TTL_ATTRIBUTE},
                ExpressionAttributeValues={":expires": {"N": str(expires_at)}},
            )
            updated += 1
        except client.exceptions.ConditionalCheckFailedException:
            skipped += 1
    print(f"Done: {updated} updated, {skipped} skipped (concurrent write).")


if __name__ == "__main__":
    main()
