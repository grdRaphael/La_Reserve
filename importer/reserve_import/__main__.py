import multiprocessing
import sys

from .cli import main

if __name__ == "__main__":
    # Nécessaire sous Windows pour préparer plusieurs photos en parallèle.
    multiprocessing.freeze_support()
    sys.exit(main())
