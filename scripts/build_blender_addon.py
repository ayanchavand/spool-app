#!/usr/bin/env python3
"""
Build script to package the Reference Vault Blender Add-on into installable zip archives.
Generates:
  1. reference_vault.zip               (Blender 4.2 / 4.3 / 4.4 / 5.0+ Extension format)
  2. reference_vault_extension.zip     (Alias for Blender 4.2+ Extension format)
  3. refvault_blender.zip              (Legacy Add-on format with nested root directory)
"""

import os
import shutil
import zipfile

def build_addons():
    repo_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    src_dir = os.path.join(repo_root, "apps", "blender-addon")

    if not os.path.exists(src_dir):
        print(f"Error: Source directory not found: {src_dir}")
        return

    # 1. Blender 4.2 - 5.0+ Extension ZIP (reference_vault.zip) - files directly at root
    ext_zip_path = os.path.join(repo_root, "reference_vault.zip")
    with zipfile.ZipFile(ext_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
            for file in files:
                if file.endswith(".pyc") or file.startswith("."):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, src_dir)
                zf.write(full_path, rel_path)

    # Copy to alias reference_vault_extension.zip
    alias_ext_path = os.path.join(repo_root, "reference_vault_extension.zip")
    shutil.copyfile(ext_zip_path, alias_ext_path)

    print(f"✅ Built Blender 4.2/5.0 Extension ZIP: {ext_zip_path} ({os.path.getsize(ext_zip_path):,} bytes)")

    # 2. Legacy Add-on ZIP (refvault_blender.zip) - nested inside refvault_blender/
    standard_zip_path = os.path.join(repo_root, "refvault_blender.zip")
    with zipfile.ZipFile(standard_zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for root, dirs, files in os.walk(src_dir):
            dirs[:] = [d for d in dirs if d != "__pycache__" and not d.startswith(".")]
            for file in files:
                if file.endswith(".pyc") or file.startswith("."):
                    continue
                full_path = os.path.join(root, file)
                rel_path = os.path.relpath(full_path, src_dir)
                arcname = os.path.join("refvault_blender", rel_path)
                zf.write(full_path, arcname)

    # Also update apps/blender-addon.zip
    apps_zip_path = os.path.join(repo_root, "apps", "blender-addon.zip")
    shutil.copyfile(standard_zip_path, apps_zip_path)

    print(f"✅ Built Legacy Add-on ZIP: {standard_zip_path} ({os.path.getsize(standard_zip_path):,} bytes)")
    print(f"✅ Updated: {apps_zip_path} ({os.path.getsize(apps_zip_path):,} bytes)")

if __name__ == "__main__":
    build_addons()
