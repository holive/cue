#include <ggml-backend.h>
#include <whisper.h>
#include <cstdint>
#include <cstdio>
#include <string>
#include <vector>

// One session per process. Each request and UTF-8 response starts with a
// little-endian byte count. Cue and this helper run on the same Mac.
int main(int argc, char **argv) {
    if (argc != 4) return 1;
    ggml_backend_load_all_from_path(GGML_DIR);
    auto config = whisper_context_default_params();
    config.use_gpu = std::string(argv[3]) != "cpu";
    auto ctx = whisper_init_from_file_with_params(argv[1], config);
    if (!ctx) return 2;
    auto p = whisper_full_default_params(WHISPER_SAMPLING_GREEDY);
    p.language = argv[2];
    p.no_context = true;
    p.no_timestamps = true;
    p.greedy.best_of = 1;
    p.print_progress = p.print_realtime = p.print_timestamps = false;
    uint32_t bytes;
    while (fread(&bytes, sizeof bytes, 1, stdin)) {
        if (!bytes || bytes % 2 || bytes > 26 * 32000) return 3;
        std::vector<int16_t> pcm(bytes / 2);
        if (fread(pcm.data(), 1, bytes, stdin) != bytes) return 3;
        std::vector<float> samples;
        samples.reserve(pcm.size());
        for (auto value : pcm) samples.push_back(value / 32768.f);
        if (whisper_full(ctx, p, samples.data(), samples.size())) return 4;
        std::string text;
        for (int i = 0; i < whisper_full_n_segments(ctx); ++i)
            text += whisper_full_get_segment_text(ctx, i);
        bytes = text.size();
        fwrite(&bytes, sizeof bytes, 1, stdout);
        fwrite(text.data(), 1, bytes, stdout);
        fflush(stdout);
    }
    whisper_free(ctx);
}
