#!/usr/bin/env python3
import sys
import subprocess
import argparse

def resolve_inode(serial, inode):
    try:
        # Check known files first (extremely fast)
        known_files = [
            "/data/user/0/com.android.memorylab/files/thrash_test.bin",
            "/system/framework/framework.jar",
        ]
        for f in known_files:
            try:
                res = subprocess.check_output(["adb", "-s", serial, "shell", "ls", "-i", f], stderr=subprocess.DEVNULL).decode('utf-8')
                if str(inode) in res:
                    return f
            except Exception:
                continue

        # Fallback to slow find
        cmd = ["adb", "-s", serial, "shell", "find", "/system", "/data", "/apex", "/data/user/0", "-inum", str(inode), "-maxdepth", "4", "2>/dev/null"]
        result = subprocess.check_output(cmd).decode('utf-8').strip()
        return result if result else f"Unknown (Inode {inode})"
    except Exception as e:
        return f"Error resolving {inode}: {e}"

def main():
    parser = argparse.ArgumentParser(description="Resolve inodes to filenames via ADB.")
    parser.add_argument("-s", "--serial", required=True, help="Device serial number")
    args = parser.parse_args()

    # Read inodes from stdin (one per line, handle potential CSV/quotes)
    unique_inodes = set()
    for line in sys.stdin:
        line = line.strip().strip('"')
        if line and line.isdigit():
            unique_inodes.add(int(line))

    if not unique_inodes:
        print("No valid inodes provided via stdin.")
        return

    print(f"Resolving {len(unique_inodes)} unique inodes for device {args.serial}...")
    for inode in sorted(unique_inodes):
        path = resolve_inode(args.serial, inode)
        print(f"Inode {inode} -> {path}")

if __name__ == "__main__":
    main()
