package com.smartdairy.ai.voice;

import com.smartdairy.ai.exception.AiServiceException;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

import java.nio.charset.StandardCharsets;
import java.util.Base64;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

class SarvamTtsClientTest {

    @Test
    void throwsWhenApiKeyIsMissing() {
        RestClient client = RestClient.builder().baseUrl("https://api.sarvam.ai").build();
        SarvamTtsClient sarvam = new SarvamTtsClient(client, "", "bulbul:v3", "shubh");

        assertThatThrownBy(() -> sarvam.synthesize("Hello", "en", "alloy"))
                .isInstanceOf(AiServiceException.class)
                .hasMessageContaining("TTS_API_KEY");
    }

    @Test
    void synthesizesHindiAudioWithMappedSpeakerAndDecodesBase64() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.sarvam.ai");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        SarvamTtsClient sarvam = new SarvamTtsClient(builder.build(), "test-sarvam-key", "bulbul:v3", "shubh");

        byte[] expectedBytes = "fake-mp3-audio".getBytes(StandardCharsets.UTF_8);
        String encoded = Base64.getEncoder().encodeToString(expectedBytes);
        String responseJson = "{\"request_id\":\"req-1\",\"audios\":[\"" + encoded + "\"]}";

        server.expect(requestTo("https://api.sarvam.ai/text-to-speech"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header("api-subscription-key", "test-sarvam-key"))
                .andExpect(content().string(containsString("\"target_language_code\":\"hi-IN\"")))
                .andExpect(content().string(containsString("\"speaker\":\"ritu\"")))
                .andExpect(content().string(containsString("\"output_audio_codec\":\"mp3\"")))
                .andRespond(withSuccess(responseJson, MediaType.APPLICATION_JSON));

        byte[] result = sarvam.synthesize("नमस्ते", "hi", "nova");

        assertThat(result).isEqualTo(expectedBytes);
        server.verify();
    }

    @Test
    void synthesizesMarathiWithDefaultSpeaker() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.sarvam.ai");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        SarvamTtsClient sarvam = new SarvamTtsClient(builder.build(), "test-sarvam-key", "bulbul:v3", "shubh");

        byte[] expectedBytes = new byte[]{1, 2, 3, 4};
        String encoded = Base64.getEncoder().encodeToString(expectedBytes);
        String responseJson = "{\"request_id\":\"req-2\",\"audios\":[\"" + encoded + "\"]}";

        server.expect(requestTo("https://api.sarvam.ai/text-to-speech"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().string(containsString("\"target_language_code\":\"mr-IN\"")))
                .andExpect(content().string(containsString("\"speaker\":\"shubh\"")))
                .andRespond(withSuccess(responseJson, MediaType.APPLICATION_JSON));

        byte[] result = sarvam.synthesize("नमस्कार", "mr", "default");

        assertThat(result).isEqualTo(expectedBytes);
        server.verify();
    }

    @Test
    void throwsWhenSarvamReturnsEmptyAudios() {
        RestClient.Builder builder = RestClient.builder().baseUrl("https://api.sarvam.ai");
        MockRestServiceServer server = MockRestServiceServer.bindTo(builder).build();
        SarvamTtsClient sarvam = new SarvamTtsClient(builder.build(), "test-sarvam-key", "bulbul:v3", "shubh");

        server.expect(requestTo("https://api.sarvam.ai/text-to-speech"))
                .andRespond(withSuccess("{\"request_id\":\"req-3\",\"audios\":[]}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> sarvam.synthesize("Hello", "en", "alloy"))
                .isInstanceOf(AiServiceException.class)
                .hasMessageContaining("empty audio payload");
    }
}

