"""The institution's doors, and what answers its files, its problems and its backups.

Each module that declares a door is imported here, so the list of acts is whole wherever one is.
"""

from traitform_mcp.institution import backup, doors, files, problems

__all__ = ["backup", "doors", "files", "problems"]
