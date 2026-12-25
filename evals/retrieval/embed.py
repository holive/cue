"""Optional CPU benchmark. Reads only synthetic fixtures and local model files."""
import json, resource, statistics, sys, time
from pathlib import Path

start = time.perf_counter()
import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(sys.argv[1])
opts = ort.SessionOptions()
opts.intra_op_num_threads = 1
model = ort.InferenceSession(str(root / "model_quantized.onnx"), opts, providers=["CPUExecutionProvider"])
tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
print("Import + model load (s)", time.perf_counter() - start, file=sys.stderr)


def encode(text):
    ids = np.array([tokenizer.encode(text).ids[:128]], dtype=np.int64)
    features = {"input_ids": ids, "attention_mask": np.ones_like(ids), "token_type_ids": np.zeros_like(ids)}
    hidden = model.run(None, {i.name: features[i.name] for i in model.get_inputs()})[0]
    pooled = hidden.mean(axis=1)[0]
    return pooled / np.linalg.norm(pooled)


latencies = []
build = []
scores = {}
projects = json.loads(Path(__file__).with_name("projects.json").read_text())
for project in projects:
    project["cases"].extend(json.loads(Path(__file__).with_name("transfer.json").read_text())[project["name"]])
    start = time.perf_counter()
    vectors = np.array([encode(note) for note in project["notes"]])
    build.append((time.perf_counter() - start) * 1000)
    for key, query, _ in project["cases"]:
        start = time.perf_counter()
        scores[key] = (vectors @ encode(query)).tolist()
        latencies.append((time.perf_counter() - start) * 1000)
print("Index ms per project", build, file=sys.stderr)
print("Query ms median / p95", statistics.median(latencies), np.percentile(latencies, 95), file=sys.stderr)
print("Peak RSS (Linux KiB)", resource.getrusage(resource.RUSAGE_SELF).ru_maxrss, file=sys.stderr)
print(json.dumps(scores))
